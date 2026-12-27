<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet
  version="1.0"
  xmlns:xsl="http://www.w3.org/1999/XSL/Transform"
  xmlns:atom="http://www.w3.org/2005/Atom"
  xmlns:dc="http://purl.org/dc/elements/1.1/"
>
  <xsl:output method="html" version="1.0" encoding="UTF-8" indent="yes"/>

  <xsl:template match="/">
    <html lang="en">
      <head>
        <meta charset="UTF-8"/>
        <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
        <title><xsl:value-of select="/rss/channel/title"/> — RSS Feed</title>
        <style>
          :root {
            color-scheme: dark;
            --bg: #0b0e14;
            --card: #121722;
            --border: #1f2636;
            --text: #eef1f7;
            --muted: #98a2b3;
            --subtle: #667085;
            --accent: #f59e0b;
            --accent-soft: rgba(245, 158, 11, 0.14);
          }
          * { box-sizing: border-box; }
          body {
            margin: 0;
            padding: 0;
            background: var(--bg);
            color: var(--text);
            font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            line-height: 1.6;
            -webkit-font-smoothing: antialiased;
          }
          a { color: #fbbf24; text-decoration: none; }
          a:hover { text-decoration: underline; }
          .wrap {
            max-width: 740px;
            margin: 0 auto;
            padding: 32px 20px 64px;
          }
          .top {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 16px;
            margin-bottom: 24px;
            flex-wrap: wrap;
          }
          .brand {
            display: flex;
            align-items: center;
            gap: 12px;
          }
          .badge {
            display: inline-flex;
            align-items: center;
            padding: 4px 10px;
            border-radius: 999px;
            background: var(--accent-soft);
            color: #fcd34d;
            font-size: 11px;
            font-weight: 800;
            letter-spacing: 0.08em;
            text-transform: uppercase;
          }
          h1 {
            margin: 8px 0 4px;
            font-size: 26px;
            font-weight: 900;
            letter-spacing: -0.02em;
          }
          .subtitle {
            margin: 0;
            color: var(--muted);
            font-size: 14px;
          }
          .back-link {
            display: inline-flex;
            align-items: center;
            gap: 6px;
            padding: 7px 14px;
            border-radius: 999px;
            border: 1px solid var(--border);
            background: var(--card);
            color: var(--text);
            font-size: 12px;
            font-weight: 600;
          }
          .back-link:hover {
            border-color: rgba(245, 158, 11, 0.5);
            text-decoration: none;
          }
          .box {
            background: var(--card);
            border: 1px solid var(--border);
            border-radius: 16px;
            padding: 18px 20px;
            margin-bottom: 24px;
          }
          .box-title {
            margin: 0 0 6px;
            font-size: 12px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.09em;
            color: #fcd34d;
          }
          .box-desc {
            margin: 0 0 12px;
            font-size: 13px;
            color: var(--muted);
          }
          .url-row {
            display: flex;
            gap: 8px;
            align-items: center;
          }
          .url-input {
            width: 100%;
            padding: 9px 12px;
            border-radius: 10px;
            border: 1px solid var(--border);
            background: #080b11;
            color: var(--text);
            font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
            font-size: 12px;
          }
          .feeds-nav {
            display: flex;
            flex-wrap: wrap;
            gap: 8px;
            margin-top: 14px;
            padding-top: 14px;
            border-top: 1px solid var(--border);
          }
          .feed-pill {
            display: inline-flex;
            align-items: center;
            padding: 5px 11px;
            border-radius: 999px;
            border: 1px solid var(--border);
            background: rgba(255, 255, 255, 0.02);
            color: var(--muted);
            font-size: 12px;
            font-weight: 600;
          }
          .feed-pill:hover {
            border-color: rgba(245, 158, 11, 0.45);
            color: var(--text);
            text-decoration: none;
          }
          .section-label {
            font-size: 11px;
            font-weight: 800;
            text-transform: uppercase;
            letter-spacing: 0.1em;
            color: var(--subtle);
            margin: 24px 0 12px;
          }
          .item {
            background: var(--card);
            border: 1px solid var(--border);
            border-radius: 14px;
            padding: 16px 18px;
            margin-bottom: 12px;
          }
          .item-meta {
            display: flex;
            align-items: center;
            gap: 8px;
            flex-wrap: wrap;
            margin-bottom: 6px;
            font-size: 11px;
            color: var(--subtle);
          }
          .cat {
            display: inline-block;
            padding: 2px 8px;
            border-radius: 999px;
            background: var(--accent-soft);
            color: #fcd34d;
            font-weight: 800;
            font-size: 10px;
            letter-spacing: 0.06em;
            text-transform: uppercase;
          }
          .item-title {
            margin: 0 0 6px;
            font-size: 16px;
            font-weight: 700;
            line-height: 1.35;
          }
          .item-title a {
            color: var(--text);
          }
          .item-title a:hover {
            color: #fcd34d;
          }
          .item-desc {
            margin: 0;
            font-size: 13.5px;
            color: var(--muted);
            line-height: 1.55;
          }
          .empty {
            text-align: center;
            padding: 36px 20px;
            color: var(--muted);
            border: 1px dashed var(--border);
            border-radius: 14px;
            font-size: 14px;
          }
          footer {
            margin-top: 32px;
            padding-top: 16px;
            border-top: 1px solid var(--border);
            text-align: center;
            font-size: 12px;
            color: var(--subtle);
          }
        </style>
      </head>
      <body>
        <div class="wrap">
          <div class="top">
            <div>
              <span class="badge">RSS 2.0 Feed</span>
              <h1><xsl:value-of select="/rss/channel/title"/></h1>
              <p class="subtitle"><xsl:value-of select="/rss/channel/description"/></p>
            </div>
            <a class="back-link" href="https://citadelwire.com">← Back to citadelwire.com</a>
          </div>

          <div class="box">
            <div class="box-title">Subscribe in your RSS reader</div>
            <p class="box-desc">
              Copy this feed URL into NetNewsWire, Feedly, Reeder, Miniflux, Inoreader, or any RSS app. Updates automatically every 15 minutes.
            </p>
            <div class="url-row">
              <input class="url-input" type="text" readonly="readonly">
                <xsl:attribute name="value">
                  <xsl:value-of select="/rss/channel/atom:link[@rel='self']/@href"/>
                </xsl:attribute>
              </input>
            </div>
            <div class="feeds-nav">
              <a class="feed-pill" href="/feed.xml">All Wires</a>
              <a class="feed-pill" href="/feed/briefings.xml">Briefings</a>
              <a class="feed-pill" href="/feed/morning.xml">Morning</a>
              <a class="feed-pill" href="/feed/daily.xml">Daily</a>
              <a class="feed-pill" href="/feed/weekly.xml">Weekly</a>
              <a class="feed-pill" href="/feed/forward.xml">Forward</a>
              <a class="feed-pill" href="/feed/editor.xml">Editor</a>
              <a class="feed-pill" href="/feed/code.xml">Code</a>
              <a class="feed-pill" href="/feed.json">JSON Feed</a>
            </div>
          </div>

          <div class="section-label">
            Recent Entries (<xsl:value-of select="count(/rss/channel/item)"/>)
          </div>

          <xsl:choose>
            <xsl:when test="count(/rss/channel/item) &gt; 0">
              <xsl:for-each select="/rss/channel/item">
                <article class="item">
                  <div class="item-meta">
                    <xsl:if test="category">
                      <span class="cat"><xsl:value-of select="category"/></span>
                    </xsl:if>
                    <span><xsl:value-of select="pubDate"/></span>
                  </div>
                  <h2 class="item-title">
                    <a>
                      <xsl:attribute name="href"><xsl:value-of select="link"/></xsl:attribute>
                      <xsl:value-of select="title"/>
                    </a>
                  </h2>
                  <p class="item-desc"><xsl:value-of select="description"/></p>
                </article>
              </xsl:for-each>
            </xsl:when>
            <xsl:otherwise>
              <div class="empty">
                No recent items in this feed yet. Check back shortly or browse <a href="https://citadelwire.com">citadelwire.com</a>.
              </div>
            </xsl:otherwise>
          </xsl:choose>

          <footer>
            <a href="https://citadelwire.com">CITADEL WIRE</a> · <a href="https://citadelwire.com/donate">Support independent, high signal news</a>
          </footer>
        </div>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>
