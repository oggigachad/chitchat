import os
import sys
import subprocess

if __name__ == '__main__':
    backend_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'django_backend')
    print("Launching ChitChat Celery Background Worker ...")
    env = os.environ.copy()
    env['DJANGO_SETTINGS_MODULE'] = 'chitchat_backend.settings'
    cmd = [
        sys.executable, '-m', 'celery',
        '-A', 'chitchat_api.tasks',
        'worker', '--loglevel=info', '-P', 'threads'
    ]
    sys.exit(subprocess.call(cmd, cwd=backend_dir, env=env))

