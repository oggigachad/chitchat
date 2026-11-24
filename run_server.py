import os
import sys
import subprocess

if __name__ == '__main__':
    backend_dir = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'django_backend')
    print("Launching ChitChat Django 5 + Channels ASGI Server on http://localhost:4000 ...")
    cmd = [
        sys.executable, '-m', 'daphne',
        '-b', '0.0.0.0',
        '-p', '4000',
        'chitchat_backend.asgi:application'
    ]
    sys.exit(subprocess.call(cmd, cwd=backend_dir))

