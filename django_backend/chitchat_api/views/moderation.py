from rest_framework.decorators import api_view
from rest_framework.response import Response

from ..models import UserReport, ChitChatUser
from .common import require_auth, record_audit, check_spam_and_enforce_ban


@api_view(['POST'])
@require_auth
def report_problem(request):
    """
    Submits user problem/bug reports.
    """
    user = request.user_obj
    spam_resp = check_spam_and_enforce_ban(user, 'report_problem', max_per_min=8, ban_days=5)
    if spam_resp is not None:
        return spam_resp
    issue = (request.data.get('issue') or request.data.get('text') or '').strip()
    category = request.data.get('category', 'general')
    record_audit(user.id, 'PROBLEM_REPORTED', {'issue': issue, 'category': category, 'reporterId': str(user.id)}, request)
    return Response({'success': True, 'message': 'Thank you! Your feedback has been received.'})


@api_view(['GET'])
@require_auth
def get_moderation_reports(request):
    """
    Permission-scoped moderation queue.
    Moderators only have access to submitted UserReports for content review.
    Cannot view private direct messages, raw search logs, or database secrets.
    """
    caller = request.user_obj
    is_moderator = (
        caller.is_verified and 
        bool(set(caller.badges or []) & {'Moderator', 'Staff', 'Administrator', 'Operations'})
    )
    if not is_moderator:
        return Response({'error': 'Forbidden: Scoped moderator permissions required.'}, status=403)

    reports = UserReport.objects.order_by('-created_at')[:50]
    user_ids = set()
    for r in reports:
        if r.reporter_id:
            user_ids.add(r.reporter_id)
        if r.target_user_id:
            user_ids.add(r.target_user_id)
    user_map = {str(u.id): u.username for u in ChitChatUser.objects.filter(id__in=user_ids)}

    results = []
    for r in reports:
        results.append({
            'id': str(r.id),
            'reporter': {
                'id': str(r.reporter_id),
                'username': user_map.get(str(r.reporter_id), 'user'),
            },
            'targetUser': {
                'id': str(r.target_user_id),
                'username': user_map.get(str(r.target_user_id), 'target'),
            },
            'reason': r.reason,
            'details': r.details,
            'status': r.status,
            'createdAt': r.created_at.isoformat() if r.created_at else '',
        })

    return Response({
        'reports': results,
        'totalQueued': len(results)
    })


@api_view(['POST'])
@require_auth
def take_moderation_action(request, report_id):
    """
    Execute a scoped moderation action on an assigned report.
    Allowed actions: 'dismiss', 'resolve', 'hide_content', 'warn_user'.
    All actions are logged in tamper-evident AuditLog.
    """
    caller = request.user_obj
    is_moderator = (
        caller.is_verified and 
        bool(set(caller.badges or []) & {'Moderator', 'Staff', 'Administrator', 'Operations'})
    )
    if not is_moderator:
        return Response({'error': 'Forbidden: Scoped moderator permissions required.'}, status=403)

    report = UserReport.objects.filter(id=report_id).first()
    if not report:
        return Response({'error': 'Report not found.'}, status=404)

    if report.status != 'pending':
        return Response({'error': f"Report has already been {report.status}."}, status=400)

    action = request.data.get('action', '').strip().lower()
    notes = request.data.get('notes', '').strip()

    if action not in ('dismiss', 'resolve', 'hide_content', 'warn_user'):
        return Response({'error': f"Invalid moderation action '{action}'. Allowed: dismiss, resolve, hide_content, warn_user."}, status=400)

    report.status = 'resolved' if action in ('resolve', 'hide_content', 'warn_user') else 'dismissed'
    report.save()

    record_audit(
        caller.id,
        'MODERATION_ACTION_TAKEN',
        {
            'reportId': str(report.id),
            'action': action,
            'notes': notes,
            'targetUserId': str(report.target_user_id) if report.target_user_id else None
        },
        request
    )

    return Response({
        'success': True,
        'reportId': str(report.id),
        'status': report.status,
        'actionTaken': action
    })
