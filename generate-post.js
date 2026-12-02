const fs = require('fs');
const path = require('path');
const https = require('https');

const API_KEY = String(process.env.GEMINI_API_KEY || '')
  .trim()
  .replace(/^["']|["']$/g, '');

console.log('GEMINI_API_KEY length: ' + API_KEY.length);

if (!API_KEY) {
  console.error('Missing GEMINI_API_KEY');
  process.exit(1);
}

const MODELS = [
  'gemini-3.8-flash',
  'gemini-3.6-flash',
  'gemini-3.5-flash-lite',
  'gemini-4-hydrogen'
];

const TOPICS = [
  'Best Chicken and Mutton Dum Biryani in Ambala Cantt for Lunch or Dinner',
  'Why Slow-Cooked Dum Biryani Beats Regular Pulao Every Time',
  'Top Veg & Paneer Biryani Options Near BC Bazaar, Staff Road, Ambala Cantt',
  'Firecracker Chicken Biryani - Dum Style: A Spicy Treat for Biryani Lovers in Ambala',
  'Hosting a Family Dinner or Office Lunch in Ambala? Easy Biryani & Kebab Combos',
  'Royal Dum Soya Chaap Biryani: High-Protein Vegetarian Comfort Food in Ambala Cantt',
  'Evening Snacks in Ambala Cantt: Chicken Seekh Kebab, Tikka, Lollipop & Cheese Corn Bites',
  'Dine-In, Quick Pickup, or Delivery: How to Enjoy Hot Biryani Anytime in Ambala'
];

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function slugify(text) {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
}

function parseJsonResponse(rawText) {
  if (!rawText) {
    throw new Error('Empty response from Gemini');
  }
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/i, '');
  return JSON.parse(cleaned);
}

function postJson(modelName, payloadObj) {
  return new Promise((resolve, reject) => {
    const body = JSON.stringify(payloadObj);
    const cleanModel = String(modelName).trim();
    const base = '[https://generativelanguage.googleapis.com](https://generativelanguage.googleapis.com)';
    const fullUrl = new URL(
      base + '/v1beta/models/' + cleanModel + ':generateContent?key=' + API_KEY
    );

    const req = https.request(
      {
        protocol: fullUrl.protocol,
        hostname: fullUrl.hostname,
        port: fullUrl.port || 443,
        path: fullUrl.pathname + fullUrl.search,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(body)
        }
      },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => {
          raw += chunk;
        });
        res.on('end', () => {
          if (res.statusCode < 200 || res.statusCode >= 300) {
            return reject(new Error('HTTP ' + res.statusCode + ': ' + raw));
          }
          resolve(raw);
        });
      }
    );

    req.on('error', (err) => reject(err));
    req.write(body);
    req.end();
  });
}

async function generateWithFallback(prompt) {
  const errors = [];
  const payload = {
    contents: [{ parts: [{ text: prompt }] }],
    generationConfig: { responseMimeType: 'application/json' }
  };

  for (const model of MODELS) {
    const cleanModel = String(model).trim();
    console.log('Trying model: ' + cleanModel);
    try {
      const rawResponse = await postJson(cleanModel, payload);
      const data = JSON.parse(rawResponse);
      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
      const parsed = parseJsonResponse(rawText);

      if (!parsed.title || !parsed.bodyHtml) {
        throw new Error('Missing required fields in model JSON output');
      }

      console.log('Succeeded with model: ' + cleanModel);
      return parsed;
    } catch (err) {
      console.warn('Model ' + cleanModel + ' failed: ' + err.message);
      errors.push(cleanModel + ' -> ' + err.message);
    }
  }

  throw new Error('All fallback models failed:\n' + errors.join('\n'));
}

async function run() {
  const today = new Date().toISOString().slice(0, 10);
  const weekIndex = Math.floor(Date.now() / (7 * 24 * 60 * 60 * 1000)) % TOPICS.length;
  const topic = TOPICS[weekIndex];

  const prompt = [
    'Write an engaging, local-SEO-optimized blog post (450-600 words) for "Biryani On-The-Go", a biryani cafe at BC Bazaar, Staff Road, Ambala Cantt (tagline: "Authentic Flavour, Anytime!", phone: 90342 70968, menu page: /Menu.html).',
    'Topic: ' + topic,
    'Requirements:',
    '- Target people searching in Ambala and Ambala Cantt for fresh biryani, kebabs, snacks, dine-in, or quick walk-in/pickup meals.',
    '- Mention relevant items from our menu naturally (Chicken Biryani, Mutton Biryani, Firecracker Chicken Biryani - Dum Style, Veg Biryani, Paneer Biryani, Royal Dum Soya Chaap Biryani, Chicken Seekh Kebab, Chicken Tikka, Chicken Lollipop Dry, Cheese Corn Bites).',
    '- Include 2-3 clear <h2> subheadings and short, readable paragraphs.',
    '- Do NOT include hashtags (#).',
    '- End with a warm invitation to visit our cafe at BC Bazaar, Staff Road, Ambala Cantt for dine-in or quick pickup, and link to /Menu.html.',
    'Return ONLY valid JSON with this exact shape (no markdown fences):',
    '{',
    '  "title": "SEO page title under 65 characters",',
    '  "metaDescription": "Compelling meta description under 155 characters",',
    '  "excerpt": "2-sentence summary for the blog index card",',
    '  "bodyHtml": "Clean HTML using only <h2>, <p>, <ul>, <li>, <strong>, and <a href=\'/Menu.html\'> tags"',
    '}'
  ].join('\n');

  const post = await generateWithFallback(prompt);

  const slug = today + '-' + slugify(post.title);
  const fileName = slug + '.html';
  const blogDir = path.join(__dirname, 'blog');
  fs.mkdirSync(blogDir, { recursive: true });

  const postHtml = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(post.title)} | Biryani On-The-Go</title>
  <meta name="description" content="${escapeHtml(post.metaDescription || '')}" />
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 0; background: #fffaf5; color: #2b1810; line-height: 1.7; }
    header { background: #7a1c1c; color: #fff; padding: 1.25rem 1rem; text-align: center; border-bottom: 4px solid #f26522; }
    header a { color: #ffd9b3; text-decoration: none; font-weight: 600; margin: 0 0.75rem; }
    article { max-width: 760px; margin: 2rem auto; padding: 1.5rem; background: #fff; border-radius: 8px; border: 1px solid #f0d9c8; }
    h1 { color: #7a1c1c; line-height: 1.25; }
    h2 { color: #b83b14; margin-top: 1.5rem; }
    .meta { font-size: 0.9rem; color: #7c5c4c; margin-bottom: 1.25rem; }
    .cta-box { background: #fff3e6; border-left: 4px solid #f26522; padding: 1rem 1.25rem; margin-top: 2rem; border-radius: 6px; }
    footer { text-align: center; padding: 2rem 1rem; font-size: 0.9rem; color: #6e4e3e; }
  </style>
</head>
<body>
  <header>
    <strong>Biryani On-The-Go</strong> — Authentic Flavour, Anytime!
    <nav style="margin-top:0.5rem;">
      <a href="/index.html">Home</a>
      <a href="/Menu.html">Menu</a>
      <a href="/blog.html">Blog</a>
    </nav>
  </header>

  <article>
    <div class="meta">Published on ${today} • BC Bazaar, Staff Road, Ambala Cantt</div>
    <h1>${escapeHtml(post.title)}</h1>
    ${post.bodyHtml}
    <div class="cta-box">
      <strong>Craving Authentic Dum Biryani in Ambala Cantt?</strong><br />
      Visit <strong>Biryani On-The-Go</strong> at BC Bazaar, Staff Road, Ambala Cantt for fresh dine-in or fast pickup, or check our full <a href="/Menu.html">Menu</a>. Call/WhatsApp: <strong>90342 70968</strong>.
    </div>
  </article>

  <footer>
    &copy; ${new Date().getFullYear()} Biryani On-The-Go • <a href="/blog.html">More Articles</a> • <a href="/Menu.html">View Menu</a>
  </footer>
</body>
</html>`;

  fs.writeFileSync(path.join(blogDir, fileName), postHtml, 'utf8');

  const indexPath = path.join(__dirname, 'blog.html');
  if (fs.existsSync(indexPath)) {
    let indexHtml = fs.readFileSync(indexPath, 'utf8');
    const cardHtml = `    <div class="post-card">
      <div class="meta">${today}</div>
      <h2><a href="/blog/${fileName}">${escapeHtml(post.title)}</a></h2>
      <p>${escapeHtml(post.excerpt || '')}</p>
    </div>\n`;

    if (indexHtml.includes('<!-- BLOG_LIST_START -->') && indexHtml.includes('<!-- BLOG_LIST_END -->')) {
      indexHtml = indexHtml.replace(
        /<!-- BLOG_LIST_START -->[\s\S]*?<!-- BLOG_LIST_END -->/,
        (match) => {
          const cleaned = match.replace('<p>Fresh weekly stories and biryani guides coming right up!</p>', '');
          return cleaned.replace('<!-- BLOG_LIST_START -->', `<!-- BLOG_LIST_START -->\n${cardHtml}`);
        }
      );
      fs.writeFileSync(indexPath, indexHtml, 'utf8');
    }
  }

  console.log('Generated /blog/' + fileName);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
