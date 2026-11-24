import uuid
from django.db.models import Q
from rest_framework.decorators import api_view
from rest_framework.response import Response

from ..models import (
    Note, ProductivityTask, CalendarEvent, Announcement, Workflow, WhiteboardStroke
)
from ..sio import emit_event_sync
from .common import require_auth


@api_view(['GET'])
@require_auth
def get_productivity(request):
    user = request.user_obj
    user_id_str = str(user.id)
    notes = [n.to_dict() for n in Note.objects.filter(author_id=user.id).order_by('-updated_at')]
    tasks = [t.to_dict() for t in ProductivityTask.objects.filter(
        Q(assignee_id=user_id_str) | Q(creator_id=user_id_str)
    ).order_by('-created_at')]
    events = [e.to_dict() for e in CalendarEvent.objects.filter(
        Q(organizer_id=user_id_str) | Q(attendees__contains=user_id_str)
    ).order_by('-created_at')]
    announcements = [a.to_dict() for a in Announcement.objects.all().order_by('-created_at')]
    workflows = [w.to_dict() for w in Workflow.objects.filter(created_by=user_id_str).order_by('-created_at')]
    strokes = [s.stroke_data for s in WhiteboardStroke.objects.all()[:500]]
    return Response({
        'notes': notes,
        'tasks': tasks,
        'events': events,
        'announcements': announcements,
        'workflows': workflows,
        'whiteboardStrokes': strokes,
    })


@api_view(['POST'])
@require_auth
def create_note(request):
    user = request.user_obj
    data = request.data
    note = Note.objects.create(
        id=str(uuid.uuid4()),
        title=data.get('title', 'Untitled Note'),
        content=data.get('content', ''),
        author_id=user.id,
        author_name=user.full_name or user.username,
        last_edited_by=user.full_name or user.username
    )
    emit_event_sync('productivity:updated', {})
    return Response({'note': note.to_dict()})


@api_view(['DELETE'])
@require_auth
def delete_note(request, note_id):
    user = request.user_obj
    note = Note.objects.filter(id=note_id).first()
    if not note:
        return Response({'error': 'Note not found'}, status=404)
    if str(note.author_id) != str(user.id):
        return Response({'error': 'Forbidden: You cannot delete another user\'s note'}, status=403)
    note.delete()
    emit_event_sync('productivity:updated', {})
    return Response({'success': True})


@api_view(['POST'])
@require_auth
def create_task(request):
    user = request.user_obj
    data = request.data
    task = ProductivityTask.objects.create(
        id=str(uuid.uuid4()),
        title=data.get('title', 'New Task'),
        description=data.get('description', ''),
        status=data.get('status', 'todo'),
        priority=data.get('priority', 'medium'),
        due_date=data.get('dueDate', ''),
        assignee_id=data.get('assigneeId', user.id),
        assignee_name=data.get('assigneeName', user.full_name or user.username),
        conversation_id=data.get('conversationId', '')
    )
    emit_event_sync('productivity:updated', {})
    return Response({'task': task.to_dict()})


@api_view(['PUT'])
@require_auth
def update_task(request, task_id):
    user = request.user_obj
    task = ProductivityTask.objects.filter(id=task_id).first()
    if not task:
        return Response({'error': 'Task not found'}, status=404)

    user_id_str = str(user.id)
    if str(task.assignee_id) != user_id_str and str(getattr(task, 'creator_id', '')) != user_id_str:
        return Response({'error': 'Forbidden: You cannot modify this task'}, status=403)

    data = request.data
    for field in ['title', 'description', 'status', 'priority', 'due_date', 'assignee_id', 'assignee_name']:
        camel = ''.join(w.capitalize() if i > 0 else w for i, w in enumerate(field.split('_')))
        if camel in data: setattr(task, field, data[camel])
        elif field in data: setattr(task, field, data[field])

    task.save()
    emit_event_sync('productivity:updated', {})
    return Response({'task': task.to_dict()})


@api_view(['DELETE'])
@require_auth
def delete_task(request, task_id):
    user = request.user_obj
    task = ProductivityTask.objects.filter(id=task_id).first()
    if not task:
        return Response({'error': 'Task not found'}, status=404)
    if str(task.assignee_id) != str(user.id) and str(getattr(task, 'creator_id', '')) != str(user.id):
        return Response({'error': 'Forbidden: You cannot delete another user\'s task'}, status=403)
    task.delete()
    emit_event_sync('productivity:updated', {})
    return Response({'success': True})


@api_view(['POST'])
@require_auth
def create_event(request):
    user = request.user_obj
    data = request.data
    event = CalendarEvent.objects.create(
        id=str(uuid.uuid4()),
        title=data.get('title', 'Team Meeting'),
        description=data.get('description', ''),
        start_date=data.get('startDate', ''),
        end_date=data.get('endDate', ''),
        location=data.get('location', ''),
        organizer_id=user.id,
        attendees=data.get('attendees', [user.id])
    )
    emit_event_sync('productivity:updated', {})
    return Response({'event': event.to_dict()})


@api_view(['POST'])
@require_auth
def create_announcement(request):
    user = request.user_obj
    data = request.data
    ann = Announcement.objects.create(
        id=str(uuid.uuid4()),
        title=data.get('title', 'Notice'),
        content=data.get('content', ''),
        author_id=user.id,
        author_name=user.full_name or user.username,
        priority=data.get('priority', 'normal'),
        is_pinned=data.get('isPinned', False)
    )
    emit_event_sync('productivity:updated', {})
    return Response({'announcement': ann.to_dict()})


@api_view(['POST'])
@require_auth
def create_workflow(request):
    user = request.user_obj
    data = request.data
    wf = Workflow.objects.create(
        id=str(uuid.uuid4()),
        name=data.get('name', 'Automation'),
        trigger=data.get('trigger', 'On Message'),
        action=data.get('action', 'Create Task'),
        active=data.get('active', True),
        created_by=user.id
    )
    emit_event_sync('productivity:updated', {})
    return Response({'workflow': wf.to_dict()})
