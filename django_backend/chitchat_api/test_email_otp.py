from unittest.mock import patch
from django.core import mail
from django.test import TestCase
from rest_framework.test import APIRequestFactory
from .models import OTPVerification
from .views.auth import request_otp


@patch('chitchat_api.views.auth._rate_limit_exceeded', return_value=False)
class EmailOTPTests(TestCase):
    def request(self, purpose):
        return request_otp(APIRequestFactory().post('/api/auth/request-otp', {
            'identifier': 'otp@example.com', 'username': 'mailtest', 'purpose': purpose
        }, format='json'))

    def test_code_matches_database(self, limit):
        for purpose in ('signup', 'recovery'):
            response = self.request(purpose)
            self.assertEqual(response.status_code, 200)
            code = OTPVerification.objects.get(identifier='otp@example.com').code
            self.assertIn(code, mail.outbox[-1].body)
            self.assertIn(code, mail.outbox[-1].alternatives[0][0])
        self.assertEqual(len(mail.outbox), 2)

    def test_failed_delivery(self, limit):
        with patch('chitchat_api.tasks.send_mail', side_effect=OSError):
            self.assertEqual(self.request('signup').status_code, 503)
        self.assertFalse(OTPVerification.objects.exists())
