import os
import sys
import json
import asyncio
import logging
import requests
from aiokafka import AIOKafkaConsumer, TopicPartition

logging.basicConfig(level=logging.INFO, format='%(asctime)s [%(levelname)s] [KAFKA-CONSUMER] %(message)s')
logger = logging.getLogger('kafka_consumer')

KAFKA_BOOTSTRAP = os.getenv('KAFKA_BOOTSTRAP_SERVERS', os.getenv('KAFKA_BROKERS', '127.0.0.1:9094'))
TOPIC = os.getenv('KAFKA_SOCIAL_TOPIC', 'chitchat-social-events')
OPENSEARCH_URL = os.getenv('OPENSEARCH_URL', f"http://{os.getenv('OPENSEARCH_HOST', '127.0.0.1')}:{os.getenv('OPENSEARCH_PORT', 9200)}")


def ensure_opensearch_indices():
    """
    Ensures required search indices exist in OpenSearch.
    """
    indices = ['chitchat-posts', 'messages', 'users']
    for idx in indices:
        try:
            check_res = requests.head(f"{OPENSEARCH_URL}/{idx}", timeout=3.0)
            if check_res.status_code == 404:
                create_res = requests.put(f"{OPENSEARCH_URL}/{idx}", json={
                    "settings": {"number_of_shards": 1, "number_of_replicas": 0}
                }, timeout=3.0)
                logger.info(f"Created OpenSearch index '{idx}': HTTP {create_res.status_code}")
        except Exception as e:
            logger.warning(f"Could not initialize OpenSearch index '{idx}': {e}")


def index_to_opensearch(index_name: str, doc_id: str, body: dict):
    """
    Indexes document into OpenSearch.
    """
    try:
        url = f"{OPENSEARCH_URL}/{index_name}/_doc/{doc_id}"
        resp = requests.put(url, json=body, timeout=3.0)
        return resp.status_code in [200, 201]
    except Exception as e:
        logger.warning(f"Failed indexing to OpenSearch {index_name}/{doc_id}: {e}")
        return False


async def run_consumer():
    ensure_opensearch_indices()
    logger.info(f"Connecting to Kafka ({KAFKA_BOOTSTRAP}) topic '{TOPIC}' ...")

    consumer = AIOKafkaConsumer(
        bootstrap_servers=KAFKA_BOOTSTRAP,
        enable_auto_commit=False,
    )

    retry_count = 0
    while retry_count < 10:
        try:
            await consumer.start()
            parts = consumer.partitions_for_topic(TOPIC)
            if not parts:
                parts = {0}
            tps = [TopicPartition(TOPIC, p) for p in parts]
            consumer.assign(tps)
            for tp in tps:
                await consumer.seek_to_end(tp)
            logger.info(f"Connected to Kafka cluster. Actively streaming on partitions {parts} for topic '{TOPIC}' ...")
            break
        except Exception as e:
            retry_count += 1
            logger.warning(f"Kafka connection attempt {retry_count} failed ({e}), retrying in 2s...")
            await asyncio.sleep(2.0)

    try:
        async for msg in consumer:
            try:
                payload = json.loads(msg.value.decode('utf-8'))
                event = payload.get('event', '')
                data = payload.get('data', {})

                logger.info(f"Received stream event: '{event}' (offset {msg.offset})")

                if event in ['post:new', 'post:updated', 'post:archive_changed']:
                    post_id = data.get('id') or data.get('postId')
                    if post_id:
                        index_to_opensearch('chitchat-posts', str(post_id), {
                            'id': str(post_id),
                            'caption': data.get('caption', ''),
                            'authorId': data.get('authorId', ''),
                            'author': data.get('author', {}),
                            'tags': data.get('tags', []),
                            'isArchived': data.get('isArchived', False),
                            'createdAt': data.get('createdAt', ''),
                        })
                        logger.info(f"Indexed post '{post_id}' into OpenSearch")

                elif event == 'message:new':
                    msg_id = data.get('id') or data.get('messageId')
                    if msg_id:
                        index_to_opensearch('messages', str(msg_id), {
                            'id': str(msg_id),
                            'conversationId': data.get('conversationId', ''),
                            'senderId': data.get('senderId', ''),
                            'text': data.get('text', ''),
                            'createdAt': data.get('createdAt', ''),
                        })
                        logger.info(f"Indexed message '{msg_id}' into OpenSearch")

                elif event in ['user:registered', 'user:updated', 'profile:update']:
                    uid = data.get('id') or data.get('userId')
                    if uid:
                        index_to_opensearch('users', str(uid), {
                            'id': str(uid),
                            'username': data.get('username', ''),
                            'fullName': data.get('fullName', ''),
                            'bio': data.get('bio', ''),
                            'isPrivate': data.get('isPrivate', False),
                        })
                        logger.info(f"Indexed user profile '{uid}' into OpenSearch")

            except Exception as e:
                logger.error(f"Error processing Kafka message: {e}")
    finally:
        await consumer.stop()
        logger.info("Kafka consumer shut down gracefully.")


if __name__ == '__main__':
    try:
        asyncio.run(run_consumer())
    except KeyboardInterrupt:
        logger.info("Kafka consumer terminated by user.")
