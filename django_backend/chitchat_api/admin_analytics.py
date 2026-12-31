from django.shortcuts import render
from django.contrib.admin.views.decorators import staff_member_required
from django.http import HttpResponse
from django.utils.html import escape
from django.db.models import Count
from chitchat_api.models import (
    ChitChatUser, SocialPost, SearchEvent, Story, Message, CloudFile
)

@staff_member_required
def admin_analytics_view(request):
    # 1. Top searched terms
    top_queries = list(
        SearchEvent.objects.exclude(query='')
        .values('query')
        .annotate(total=Count('id'))
        .order_by('-total')[:10]
    )

    # 2. Most searched profiles
    top_searched_users = list(
        SearchEvent.objects.exclude(target_user=None)
        .values('target_user__username', 'target_user__full_name')
        .annotate(total=Count('id'))
        .order_by('-total')[:10]
    )

    # 3. Top 10 posts (bounded + prefetched to avoid N+1 and OOM)
    recent_posts = list(
        SocialPost.objects.select_related('author')
        .annotate(comment_total=Count('comments'))
        .order_by('-created_at')[:500]
    )
    top_posts = sorted(recent_posts, key=lambda p: len(p.likes or []), reverse=True)[:10]

    # 4. Top 10 users (bounded)
    recent_users = list(ChitChatUser.objects.order_by('-created_at')[:1000])
    top_users = sorted(recent_users, key=lambda u: len(u.followers or []), reverse=True)[:10]

    # Summary metrics
    counts = {
        'total_users': ChitChatUser.objects.count(),
        'total_posts': SocialPost.objects.count(),
        'total_stories': Story.objects.count(),
        'total_messages': Message.objects.count(),
        'total_files': CloudFile.objects.count(),
        'total_searches': SearchEvent.objects.count(),
    }

    html = f"""
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <title>ChitChat Operations & Analytics</title>
        <style>
            body {{
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                background-color: #0c0824;
                color: #e2e8f0;
                margin: 0;
                padding: 24px;
            }}
            .header {{
                display: flex;
                justify-content: space-between;
                align-items: center;
                border-b: 1px solid #2d2654;
                padding-bottom: 16px;
                margin-bottom: 24px;
            }}
            h1 {{ margin: 0; font-size: 24px; color: #7c3aed; }}
            .nav-link {{ color: #38bdf8; text-decoration: none; font-size: 14px; font-weight: bold; margin-left: 16px; }}
            .grid {{ display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 16px; margin-bottom: 32px; }}
            .card {{ background: #161238; border: 1px solid #2d2654; border-radius: 12px; padding: 18px; }}
            .card .num {{ font-size: 28px; font-weight: bold; color: #fff; margin-top: 6px; }}
            .card .lbl {{ font-size: 12px; color: #94a3b8; text-transform: uppercase; letter-spacing: 0.05em; }}
            .section-grid {{ display: grid; grid-template-columns: 1fr 1fr; gap: 24px; margin-bottom: 32px; }}
            table {{ width: 100%; border-collapse: collapse; font-size: 13px; }}
            th, td {{ padding: 10px 12px; text-align: left; border-bottom: 1px solid #211c4c; }}
            th {{ background: #1e1848; color: #94a3b8; font-weight: 600; }}
            tr:hover {{ background: #1a1542; }}
            .badge {{ display: inline-block; padding: 2px 8px; border-radius: 999px; background: #2d2654; color: #a78bfa; font-weight: bold; }}
        </style>
    </head>
    <body>
        <div class="header">
            <div>
                <h1>ChitChat Core Platform Analytics</h1>
                <p style="margin: 4px 0 0; color: #94a3b8; font-size: 13px;">Real-time Telemetry & Aggregation</p>
            </div>
            <div>
                <a class="nav-link" href="/admin/">Django Admin Panel</a>
                <a class="nav-link" href="/metrics" target="_blank">Prometheus Metrics</a>
            </div>
        </div>

        <div class="grid">
            <div class="card"><div class="lbl">Total Users</div><div class="num">{counts['total_users']}</div></div>
            <div class="card"><div class="lbl">Total Posts</div><div class="num">{counts['total_posts']}</div></div>
            <div class="card"><div class="lbl">Active Stories</div><div class="num">{counts['total_stories']}</div></div>
            <div class="card"><div class="lbl">Messages Sent</div><div class="num">{counts['total_messages']}</div></div>
            <div class="card"><div class="lbl">Uploaded Files</div><div class="num">{counts['total_files']}</div></div>
            <div class="card"><div class="lbl">Search Queries</div><div class="num">{counts['total_searches']}</div></div>
        </div>

        <div class="section-grid">
            <div class="card">
                <h3>Most Searched Queries</h3>
                <table>
                    <thead><tr><th>Query</th><th>Search Volume</th></tr></thead>
                    <tbody>
                        {"".join(f"<tr><td><strong>{escape(str(q['query']))}</strong></td><td><span class='badge'>{int(q['total'])}</span></td></tr>" for q in top_queries) if top_queries else "<tr><td colspan='2' style='color:#64748b;'>No query activity recorded</td></tr>"}
                    </tbody>
                </table>
            </div>

            <div class="card">
                <h3>Most Searched Profiles</h3>
                <table>
                    <thead><tr><th>Username</th><th>Name</th><th>Views</th></tr></thead>
                    <tbody>
                        {"".join(f"<tr><td>@{escape(str(u['target_user__username'] or ''))}</td><td>{escape(str(u['target_user__full_name'] or ''))}</td><td><span class='badge'>{int(u['total'])}</span></td></tr>" for u in top_searched_users) if top_searched_users else "<tr><td colspan='3' style='color:#64748b;'>No user searches recorded</td></tr>"}
                    </tbody>
                </table>
            </div>
        </div>

        <div class="section-grid">
            <div class="card">
                <h3>Top 10 Users of All Time (by Followers)</h3>
                <table>
                    <thead><tr><th>User</th><th>Followers</th><th>Following</th></tr></thead>
                    <tbody>
                        {"".join(f"<tr><td><strong>@{escape(str(u.username))}</strong> ({escape(str(u.full_name))})</td><td><span class='badge'>{len(u.followers or [])}</span></td><td>{len(u.following or [])}</td></tr>" for u in top_users) if top_users else "<tr><td colspan='3' style='color:#64748b;'>No users found</td></tr>"}
                    </tbody>
                </table>
            </div>

            <div class="card">
                <h3>Top 10 Posts of All Time (by Likes)</h3>
                <table>
                    <thead><tr><th>Author</th><th>Caption</th><th>Likes</th><th>Comments</th></tr></thead>
                    <tbody>
                        {"".join(f"<tr><td>@{escape(str(p.author.username if p.author else 'Unknown'))}</td><td>{escape(str((p.caption or '')[:40]))}</td><td><span class='badge'>{len(p.likes or [])}</span></td><td>{int(getattr(p, 'comment_total', 0))}</td></tr>" for p in top_posts) if top_posts else "<tr><td colspan='4' style='color:#64748b;'>No posts created yet</td></tr>"}
                    </tbody>
                </table>
            </div>
        </div>
    </body>
    </html>
    """
    return HttpResponse(html)

