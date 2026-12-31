import os
from unittest.mock import AsyncMock, patch

from django.test import SimpleTestCase, TestCase

from .infra import minio_address, upload_bytes_to_minio
from .models import OutboxStatus, TransactionalOutbox
from .tasks import relay_transactional_outbox
from .views.files import _validate_magic_bytes


class StorageTests(SimpleTestCase):
    def test_ports(self):
        with patch.dict(os.environ, MINIO_ENDPOINT="store", MINIO_API_PORT="9201"):
            self.assertEqual(minio_address(), ("store", 9201))
            os.environ["MINIO_ENDPOINT"] = "store:9100"
            self.assertEqual(minio_address(), ("store", 9100))

    @patch("chitchat_api.infra.get_minio_client")
    def test_new_bucket(self, factory):
        client = factory.return_value
        client.bucket_exists.return_value = False
        with patch.dict(os.environ, MINIO_BUCKET="test-media"):
            self.assertEqual(upload_bytes_to_minio(b"data", "x.txt"), "/uploads/x.txt")
        client.make_bucket.assert_called_once_with("test-media")
        client.set_bucket_policy.assert_not_called()
        self.assertEqual(client.put_object.call_args.kwargs["bucket_name"], "test-media")

    def test_media_headers(self):
        self.assertFalse(_validate_magic_bytes(".mp4", "", b"123"))
        self.assertFalse(_validate_magic_bytes(".wav", "", b"RIFF1234WEBP"))
        self.assertTrue(_validate_magic_bytes(".wav", "", b"RIFF1234WAVE"))


class RelayTests(TestCase):
    @patch("aiokafka.AIOKafkaProducer")
    def test_partial_failure(self, factory):
        producer = factory.return_value = AsyncMock()
        producer.send_and_wait.side_effect = [None, RuntimeError("offline")]
        first, second = [TransactionalOutbox.objects.create(topic="events", key=k)
                         for k in ("one", "two")]
        failed = TransactionalOutbox.objects.create(topic="events", key="three", status=OutboxStatus.FAILED)
        result = relay_transactional_outbox()
        self.assertEqual(result, {"relayed": 1, "error": "offline"})
        first.refresh_from_db()
        second.refresh_from_db()
        self.assertTrue(first.processed)
        self.assertEqual(first.status, OutboxStatus.PROCESSED)
        self.assertIsNotNone(first.processed_at)
        self.assertFalse(second.processed)
        producer.send_and_wait.side_effect = None
        self.assertEqual(relay_transactional_outbox(), {"relayed": 1})
        failed.refresh_from_db()
        self.assertFalse(failed.processed)
        producer.stop.assert_awaited()
