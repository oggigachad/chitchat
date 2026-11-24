import 'dotenv/config';
import amqp from 'amqplib';
import { execFile } from 'child_process';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOADS_DIR = path.join(__dirname, '..', 'uploads');

// =========================================================
// CHITCHAT ASYNC BACKGROUND WORKER (RabbitMQ Consumer)
// Consumes jobs published by the host Backend:
// - media_process_ffmpeg_thumbnail (FFmpeg thumbnail / transcoding)
// - message_dispatched (Push notification & analytics fan-out)
// =========================================================

const RABBITMQ_URL = process.env.RABBITMQ_URL || 'amqp://chitchat:chitchat_rabbit_2026@localhost:5672';
const QUEUE_NAME = 'chitchat_async_tasks';

async function startWorker() {
  console.log('[ChitChat Worker] Connecting to RabbitMQ broker at', RABBITMQ_URL);
  try {
    const conn = await amqp.connect(RABBITMQ_URL);
    const channel = await conn.createChannel();
    await channel.assertQueue(QUEUE_NAME, { durable: true });
    channel.prefetch(2);

    console.log(`[ChitChat Worker] Listening for background jobs on queue "${QUEUE_NAME}"...`);

    channel.consume(QUEUE_NAME, async (msg) => {
      if (!msg) return;
      try {
        const job = JSON.parse(msg.content.toString());
        console.log(`[ChitChat Worker] Processing job [${job.task}] (${job.id})`);

        if (job.task === 'media_process_ffmpeg_thumbnail' && job.payload?.filename) {
          const inputPath = path.join(UPLOADS_DIR, job.payload.filename);
          const thumbPath = path.join(UPLOADS_DIR, `thumb-${job.payload.filename}.jpg`);
          if (job.payload.mimeType?.startsWith('video/')) {
            execFile(
              'ffmpeg',
              ['-y', '-i', inputPath, '-ss', '00:00:01.000', '-vframes', '1', thumbPath],
              () => {}
            );
          }
        }

        channel.ack(msg);
      } catch (err) {
        console.error('[ChitChat Worker] Job error:', err.message);
        channel.nack(msg, false, false);
      }
    });
  } catch (err) {
    console.error('[ChitChat Worker] RabbitMQ container not reachable yet. Start Docker with: npm run infra:up');
  }
}

startWorker();

