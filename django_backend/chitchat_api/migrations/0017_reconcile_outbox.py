from django.db import migrations


def reconcile(apps, schema_editor):
    outbox = apps.get_model("chitchat_api", "TransactionalOutbox")
    outbox.objects.using(schema_editor.connection.alias).filter(
        processed=True, status="pending"
    ).update(status="processed")


class Migration(migrations.Migration):
    dependencies = [("chitchat_api", "0016_conversation_disappearing_messages")]
    operations = [migrations.RunPython(reconcile, migrations.RunPython.noop)]
