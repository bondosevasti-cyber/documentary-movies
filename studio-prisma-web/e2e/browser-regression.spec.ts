import { test, expect, type Page } from '@playwright/test';

/**
 * These tests run against the local production build (`npm run preview`).
 * They never write to production: view-counter RPCs are stubbed, the admin
 * login is mocked, and the artwork upload uses an isolated in-browser client.
 */

const SUPABASE = 'https://azrthnztbdenebqygcmp.supabase.co';
const ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImF6cnRobnp0YmRlbmVicXlnY21wIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzUxNDYyNjksImV4cCI6MjA5MDcyMjI2OX0.OlY83Zi-9k3rFnlPQyzMiB27nnmgAgETK1jy3tDo0mA';

async function isolate(page: Page) {
  // View counters are the only production writes triggered by a page view.
  await page.route('**/rest/v1/rpc/increment_*', route => route.fulfill({ status: 200, body: 'null' }));
  // No third-party playback or telemetry traffic is needed for DOM assertions.
  await page.route('https://rumble.com/**', route => route.abort());
  await page.route('https://*.rumble.com/**', route => route.abort());
  await page.route('https://cloudflareinsights.com/**', route => route.abort());
  await page.route('https://static.cloudflareinsights.com/**', route => route.abort());
}

test.describe('desktop navigation and motion', () => {
  test('primary navigation switches sections and keeps the hero', async ({ page }) => {
    await isolate(page);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/');
    await expect(page.locator('section.os-hero')).toBeVisible();
    const nav = page.getByRole('navigation', { name: 'მთავარი ნავიგაცია' });
    for (const label of ['ფილმები', 'სერიალები', 'ვიდეოები', 'სტატიები']) {
      await nav.getByRole('button', { name: label }).click();
      await expect(nav.getByRole('button', { name: label })).toHaveAttribute('aria-current', 'page');
    }
    await nav.getByRole('button', { name: 'მთავარი' }).click();
    await expect(nav.getByRole('button', { name: 'მთავარი' })).toHaveAttribute('aria-current', 'page');
  });

  test('theme toggle and documents page work', async ({ page }) => {
    await isolate(page);
    await page.goto('/');
    const shell = page.locator('.cinema-app');
    await expect(shell).not.toHaveClass(/cinema-soft/);
    await page.getByRole('button', { name: 'ფონის შეცვლა' }).click();
    await expect(shell).toHaveClass(/cinema-soft/);
    await page.getByRole('navigation', { name: 'მთავარი ნავიგაცია' }).getByRole('button', { name: 'e-book' }).click();
    await expect(page).toHaveURL(/documents\.html$/);
    await expect(page.locator('h1')).toContainText('დოკუმენტები');
  });

  test('every hero slide can be selected and its backdrop actually decodes', async ({ page }) => {
    await isolate(page);
    await page.goto('/');
    const hero = page.locator('section.os-hero');
    await expect(hero).toBeVisible();
    await hero.hover(); // pauses the 9.5s auto-advance for deterministic selection
    const steps = hero.locator('.hero-steps button');
    const total = await steps.count();
    expect(total).toBeGreaterThan(1);
    const expected = await page.evaluate(() => {
      const node = document.querySelector('#docstream-catalog');
      return JSON.parse(node?.textContent || '{}').items
        .filter((item: any) => item.topPosition >= 1 && item.topPosition <= 10)
        .sort((a: any, b: any) => a.topPosition - b.topPosition)
        .map((item: any) => item.backdropUrl);
    });
    expect(total).toBe(expected.length);
    for (let index = 0; index < total; index += 1) {
      await steps.nth(index).click();
      const active = hero.locator('.os-hero-slide.is-active img');
      await expect(active).toHaveAttribute('src', expected[index]);
      await expect.poll(async () => active.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0),
        { message: `hero slide ${index + 1} backdrop must decode` }).toBe(true);
    }
  });

  test('hero animation and style transition are still present', async ({ page }) => {
    await isolate(page);
    await page.goto('/');
    await expect(page.locator('section.os-hero')).toBeVisible();
    await expect(page.locator('.hero-reveal')).toHaveCSS('animation-name', 'hero-enter');
    await expect(page.locator('.os-hero-slide.is-active')).toHaveCSS('transition-property', 'opacity');
  });
});

test.describe('mobile navigation', () => {
  test('mobile bar navigates and desktop bar is hidden', async ({ page }) => {
    await isolate(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    const mobile = page.getByRole('navigation', { name: 'მობილური ნავიგაცია' });
    await expect(mobile).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'მთავარი ნავიგაცია' })).toBeHidden();
    await mobile.getByRole('button', { name: 'სერიალები' }).click();
    await expect(mobile.getByRole('button', { name: 'სერიალები' })).toHaveAttribute('aria-current', 'page');
    await expect(page.locator('section.os-hero')).toBeVisible();
  });
});

test.describe('Smart TV remote (simulated in Chromium, not a physical TV)', () => {
  test('remote arrows move the TV focus ring and Escape leaves TV mode', async ({ page }) => {
    await isolate(page);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.goto('/?tv=1');
    await expect(page.locator('html')).toHaveClass(/tv-mode/);
    await expect(page.locator('#docstream-tv-badge')).toBeVisible();
    const focusSnapshot = () => page.evaluate(() => {
      const element = document.querySelector('[data-tv-focus]');
      return element ? `${element.tagName}:${element.getAttribute('aria-label') || element.textContent?.trim() || element.outerHTML.slice(0, 60)}` : '';
    });
    await expect(page.locator('[data-tv-focus]')).toHaveCount(1);
    const focused = await focusSnapshot();
    expect(focused).not.toBe('');
    await page.keyboard.press('ArrowRight');
    await expect.poll(focusSnapshot).not.toBe(focused);
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('[data-tv-focus]')).toHaveCount(1);
    const stored = await page.evaluate(() => localStorage.getItem('docstream-tv-session'));
    expect(stored).toBe('1');
    await page.keyboard.press('Escape');
    await expect(page.locator('html')).not.toHaveClass(/tv-mode/);
    await expect(page.locator('#docstream-tv-badge')).toHaveCount(0);
  });
});

test.describe('film detail, playback, related titles and sharing metadata', () => {
  test('film page loads, plays, recommends related titles, and exposes social metadata', async ({ page }) => {
    await isolate(page);
    await page.goto('/film/kiss-the-ground/');
    await expect(page.locator('#detail-title')).toHaveText('Kiss the Ground');
    await expect(page.locator('#watch-button')).toBeEnabled();
    await expect(page.locator('.movie-related-card').first()).toBeVisible();
    const relatedHref = await page.locator('.movie-related-card').first().getAttribute('href');
    expect(relatedHref).toMatch(/^\/(film|series)\/|^\/watch_movie\.html\?id=/);
    await page.locator('#watch-button').click();
    await expect(page.locator('#watch-shell')).toBeVisible();
    await expect(page.locator('#watch-shell iframe')).toHaveAttribute('src', /rumble\.com\/embed\//);
    await expect(page.locator('#watch-shell iframe')).toHaveAttribute('allow', /autoplay/);

    const meta = await page.evaluate(() => ({
      ogTitle: document.querySelector('meta[property="og:title"]')?.getAttribute('content') || '',
      ogDescription: document.querySelector('meta[property="og:description"]')?.getAttribute('content') || '',
      ogImage: document.querySelector('meta[property="og:image"]')?.getAttribute('content') || '',
      ogUrl: document.querySelector('meta[property="og:url"]')?.getAttribute('content') || '',
      twitterCard: document.querySelector('meta[name="twitter:card"]')?.getAttribute('content') || '',
      canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
      schema: document.querySelector('script[type="application/ld+json"]')?.textContent || '',
    }));
    expect(meta.ogTitle).toContain('Kiss the Ground');
    expect(meta.ogDescription.length).toBeGreaterThan(40);
    expect(meta.ogImage).toMatch(/^https:\/\//);
    expect(meta.ogUrl).toContain('/film/kiss-the-ground/');
    expect(meta.twitterCard).toBe('summary_large_image');
    expect(meta.canonical).toContain('/film/kiss-the-ground/');
    expect(meta.schema).toContain('VideoObject');
  });
});

test.describe('series seasons and episodes', () => {
  test('season switch, episode selection and playback work', async ({ page }) => {
    await isolate(page);
    await page.goto('/series/love-death-robots/');
    await expect(page.locator('#detail-title')).toHaveText('სიყვარული, სიკვდილი და რობოტები');
    const views = page.locator('[data-episode-view]');
    await expect(views).toHaveCount(4);
    for (const width of [320, 900, 1440, 2048]) {
      await page.setViewportSize({width, height: 900});
      expect(await page.locator('.brand-word').first().evaluate(el => {
        const header = el.closest('header')!;
        const nav = header.querySelector('nav')!;
        const next = nav.clientWidth ? nav : header.querySelector('.nav-tools')!;
        return el.getBoundingClientRect().right <= next.getBoundingClientRect().left;
      })).toBe(true);
    }
    const seasons = page.locator('.series-season-option');
    await expect(seasons).toHaveCount(4);
    await expect(page.locator('.ds-episode-row')).toHaveCount(18);
    await page.locator('.series-season').click();
    await seasons.nth(1).click();
    await expect(page.locator('.ds-episode-row')).toHaveCount(8);
    await page.locator('.series-season').click();
    await seasons.first().click();
    await views.nth(1).click();
    await expect(page.locator('.movie-episode-track')).toHaveAttribute('data-view', 'grid');
    await views.nth(2).click();
    expect(await page.locator('.ds-episode-list').evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
    await views.nth(3).click();
    await expect(page.locator('.ds-wheel')).toHaveCSS('backdrop-filter', /blur/);
    await expect(page.locator('.ds-episode-list')).toHaveCount(0);
    const available = page.locator('.ds-wheel [role="option"]:not([aria-disabled="true"])');
    await expect(available.first()).toBeVisible();
    await available.nth(1).click();
    await expect(page.locator('.ds-wheel-activate')).toBeEnabled();
    await page.locator('.ds-wheel-activate').click();
    await expect(page.locator('#watch-shell')).toBeVisible();
    await expect(page.locator('#watch-shell iframe')).toHaveAttribute('src', /rumble\.com\/embed\//);
    await expect(page).toHaveURL(/season=1&episode=2/);
  });

  test('generated episode page plays and lists the same season', async ({ page }) => {
    await isolate(page);
    await page.goto('/series/love-death-robots/season-1/episode-1/');
    await expect(page.locator('#episode-heading')).toHaveText('სონის უპირატესობა');
    await expect(page.locator('#episode-play')).toBeEnabled();
    await expect(page.locator('#episode-related [role="option"]')).toHaveCount(18);
    await page.locator('#episode-play').click();
    await expect(page.locator('#watch-shell iframe')).toHaveAttribute('src', /rumble\.com\/embed\//);
  });
});

test.describe('short-video playback', () => {
  test('vertical video page ships a playable embed and recommendations', async ({ page }) => {
    await isolate(page);
    await page.goto('/video/akhali-chipi-romelmats-qvelaferi-sheidzleba-shetsvalos/');
    await expect(page.locator('.sv-player iframe')).toHaveAttribute('src', /rumble\.com\/embed\//);
    await expect(page.locator('.sv-player iframe')).toHaveAttribute('allow', /autoplay/);
    await expect(page.locator('.sv-rail .sv-card').first()).toBeVisible();
    expect(await page.locator('.sv-rail .sv-card').count()).toBeGreaterThan(0);
  });
});

test.describe('authentication and administrator authorization', () => {
  test('admin page is closed until an administrator session exists', async ({ page }) => {
    await isolate(page);
    await page.goto('/admin.html');
    await expect(page.locator('#login-overlay')).toBeVisible();
    await expect(page.locator('#admin-content')).toBeHidden();
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  });

  test('a non-admin account is rejected by the is_admin guard', async ({ page }) => {
    await isolate(page);
    await page.route('**/auth/v1/token?grant_type=password', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        access_token: 'isolated-test-token',
        token_type: 'bearer',
        expires_in: 3600,
        expires_at: Math.floor(Date.now() / 1000) + 3600,
        refresh_token: 'isolated-test-refresh',
        user: {
          id: '00000000-0000-4000-8000-000000000000',
          aud: 'authenticated',
          role: 'authenticated',
          email: 'isolated-tester@example.invalid',
          email_confirmed_at: new Date().toISOString(),
          phone: '',
          confirmed_at: new Date().toISOString(),
          last_sign_in_at: new Date().toISOString(),
          app_metadata: { provider: 'email', providers: ['email'] },
          user_metadata: {},
          identities: [],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        },
      }),
    }));
    await page.route('**/rest/v1/rpc/is_admin', route => route.fulfill({
      status: 200, contentType: 'application/json', body: 'false',
    }));
    await page.goto('/admin.html');
    await page.fill('#login-email', 'isolated-tester@example.invalid');
    await page.fill('#login-pass', 'not-a-real-password');
    await page.click('#btn-login');
    await expect(page.locator('#login-error')).toContainText('ადმინისტრატორის უფლება არ აქვს');
    await expect(page.locator('#admin-content')).toBeHidden();
  });

  test('the public anon key cannot claim administrator rights', async ({ request }) => {
    const response = await request.post(`${SUPABASE}/rest/v1/rpc/is_admin`, {
      headers: { apikey: ANON_KEY, authorization: `Bearer ${ANON_KEY}`, 'content-type': 'application/json' },
      data: {},
    });
    expect(response.status()).toBe(200);
    expect(await response.text()).toBe('false');
  });
});

test.describe('episode artwork upload with isolated test data', () => {
  test('valid image is converted, resized and uploaded without touching production Storage', async ({ page }) => {
    await page.goto('/about.html');
    await page.addScriptTag({ url: '/episode-artwork.js' });
    const outcome = await page.evaluate(async () => {
      const artwork = (window as any).EpisodeArtwork;
      const uploads: any[] = [];
      const client = {
        auth: { getUser: async () => ({ data: { user: { id: 'isolated-test-user' } } }) },
        storage: {
          from: (bucket: string) => ({
            upload: async (name: string, blob: Blob, options: any) => {
              uploads.push({ bucket, name, type: blob.type, size: blob.size, options });
              return { error: null };
            },
            getPublicUrl: (name: string) => ({ data: { publicUrl: `https://example.invalid/${bucket}/${name}` } }),
          }),
        },
      };
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 360;
      const context = canvas.getContext('2d')!;
      context.fillStyle = '#101217';
      context.fillRect(0, 0, 640, 360);
      context.fillStyle = '#ff4b51';
      context.fillRect(40, 40, 160, 90);
      const blob: Blob = await new Promise(resolve => canvas.toBlob(value => resolve(value!), 'image/png'));
      const file = new File([blob], 'isolated.png', { type: 'image/png' });
      const draft = await artwork.prepare(file);
      const committed = await artwork.commit(
        [{ number: 1, episodes: [{ number: 1, title: 'Isolated episode', _draftArt: draft }] }],
        client,
      );
      let httpRejected = false;
      let signedRejected = false;
      try { artwork.safeURL('http://example.com/a.png'); } catch { httpRejected = true; }
      try { artwork.safeURL('https://example.com/object/sign/a.png?token=x'); } catch { signedRejected = true; }
      return {
        uploads,
        episode: committed[0].episodes[0],
        blobType: draft.blob.type,
        width: draft.width,
        height: draft.height,
        httpRejected,
        signedRejected,
      };
    });

    expect(outcome.blobType).toBe('image/webp');
    expect(outcome.width).toBe(640);
    expect(outcome.height).toBe(360);
    expect(outcome.uploads).toHaveLength(2);
    for (const upload of outcome.uploads) {
      expect(upload.bucket).toBe('episode-images');
      expect(upload.name).toMatch(/^isolated-test-user\/[0-9a-f-]{36}\.webp$/);
      expect(upload.type).toBe('image/webp');
      expect(upload.options).toMatchObject({ contentType: 'image/webp', cacheControl: '31536000', upsert: false });
      expect(upload.size).toBeGreaterThan(0);
    }
    expect(outcome.episode.thumbnail_url).toMatch(/^https:\/\/example\.invalid\/episode-images\/isolated-test-user\//);
    expect(outcome.episode.thumbnail_small_url).toContain('isolated-test-user/');
    expect(outcome.episode.artwork_width).toBe(640);
    expect(outcome.episode.artwork_height).toBe(360);
    expect(outcome.episode.thumbnail_small_width).toBe(480);
    expect(outcome.httpRejected).toBe(true);
    expect(outcome.signedRejected).toBe(true);
  });
});

test.describe('social sharing metadata', () => {
  test('home, movie and episode pages expose complete Open Graph and Twitter tags', async ({ page }) => {
    await isolate(page);
    for (const path of ['/', '/film/kiss-the-ground/', '/video/akhali-chipi-romelmats-qvelaferi-sheidzleba-shetsvalos/', '/series/love-death-robots/season-1/episode-1/']) {
      await page.goto(path);
      const data = await page.evaluate(() => ({
        title: document.querySelector('meta[property="og:title"]')?.getAttribute('content') || '',
        description: document.querySelector('meta[property="og:description"]')?.getAttribute('content') || '',
        image: document.querySelector('meta[property="og:image"]')?.getAttribute('content') || '',
        card: document.querySelector('meta[name="twitter:card"]')?.getAttribute('content') || '',
        canonical: document.querySelector('link[rel="canonical"]')?.getAttribute('href') || '',
      }));
      expect(data.title.length, `${path} og:title`).toBeGreaterThan(5);
      expect(data.description.length, `${path} og:description`).toBeGreaterThan(40);
      expect(data.image, `${path} og:image`).toMatch(/^https:\/\/.+\/.+/);
      expect(data.card, `${path} twitter:card`).toBe('summary_large_image');
      expect(data.canonical, `${path} canonical`).toMatch(/^https:\/\/www\.docstream\.live\//);
    }
  });
});

test('direct catalogue navigation without a hero still renders card images', async ({page}) => {
  await page.goto('/?section=Discover');
  await expect(page.locator('.media-card img').first()).toBeVisible();
  await expect(page.locator('.os-hero')).toHaveCount(0);
});

test('admin video categories preserve punctuation and use normal selection controls', async ({ page }) => {
  await isolate(page);
  const category = "Director's picks";
  const title = 'Film <2026>';
  await page.route('**/rest/v1/short_videos?**', route => route.fulfill({
    json: [{id: '00000000-0000-4000-8000-000000000012', title, category, rumble_link: 'https://rumble.com/embed/vfixture/'}],
  }));
  await page.goto('/admin.html');
  await page.evaluate(async () => {
    const {loadVideos} = window as Window & {loadVideos?: () => Promise<void>};
    if (!loadVideos) throw new Error('Admin video loader is unavailable');
    await loadVideos();
  });
  await expect(page.locator('#videos-list h4')).toHaveText(title);
  const categoryButton = page.locator('#category-selector-container button').filter({hasText: category});
  await categoryButton.dispatchEvent('click');
  await expect(page.locator('#video-category-hidden')).toHaveValue(category);
  await expect(categoryButton).toHaveClass(/active/);
});

test('single-season series uses the same four independent views', async ({page}) => {
  await isolate(page);
  await page.goto('/series/dinozavrebi-tavi-1-aghzeveba-the-dinosaurs-2026/');
  await expect(page.locator('[data-episode-view]')).toHaveCount(4);
  for (const view of ['wheel', 'carousel', 'grid', 'list']) {
    await page.locator(`[data-episode-view="${view}"]`).click();
    await expect(page.locator('[data-episode-view][aria-pressed="true"]')).toHaveCount(1);
    await expect(page.locator('.ds-wheel')).toHaveCount(view === 'wheel' ? 1 : 0);
    await expect(page.locator('.ds-episode-row')).toHaveCount(view === 'wheel' ? 0 : 4);
  }
});

for (const slug of ['love-death-robots', 'dinozavrebi-tavi-1-aghzeveba-the-dinosaurs-2026']) {
  test('uncropped episode artwork ' + slug, async ({ page }) => {
    await isolate(page);
    await page.goto('/series/' + slug + '/');
    async function checkImage(selector: string) {
      const image = page.locator(selector).first();
      await image.scrollIntoViewIfNeeded();
      await expect.poll(() => image.evaluate((img: HTMLImageElement) => {
        const style = getComputedStyle(img);
        return img.naturalWidth > 0 && img.clientHeight > 0 && style.objectFit === 'contain'
          && Math.abs(img.clientWidth - img.clientHeight * img.naturalWidth / img.naturalHeight) < 2;
      })).toBe(true);
    }
    for (const width of [1440, 390]) {
      await page.setViewportSize({width, height: 850});
      for (const view of ['list','grid','carousel','wheel']) {
        await page.locator(`[data-episode-view="${view}"]`).click();
        await checkImage(view === 'wheel' ? '.ds-wheel-photo img' : '.ds-episode-row-art img');
      }
    }
    await page.locator('.ds-wheel-activate').click();
    await page.locator('[data-watch="episodes"]').click();
    await checkImage('.deck-card.selected img');
    await page.setViewportSize({width:1440,height:900});
    await checkImage('.deck-card.selected img');
  });
}

test('mixed episode sizes stay centered while scrolling the player menu', async ({page}) => {
  await isolate(page);
  await page.goto('/series/love-death-robots/?play=1&season=1&episode=1');
  await page.locator('[data-watch="episodes"]').click();
  await page.locator('.deck-card img').evaluateAll(images => images.slice(0, 3).forEach((img, i) => {
    const size = i === 1 ? '1600 900' : '900 1600';
    (img as HTMLImageElement).src = 'data:image/svg+xml,' + encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+size+'"><rect width="100%" height="100%" fill="gray"/></svg>');
  }));
  const active = page.locator('.deck-card.selected');
  await page.locator('.deck-head').hover();
  for (const [dx,dy,index] of [[0,100,1],[0,-100,0],[100,0,1]]) {
    await page.mouse.wheel(dx,dy);
    await expect(page.locator('.deck-pages [aria-pressed=true]')).toHaveText(String(index+1));
    await expect.poll(() => active.evaluate((card, i) => {
      const img = card.querySelector('img')!.getBoundingClientRect();
      const label = card.querySelector('.deck-caption')!.getBoundingClientRect();
      return Math.abs(img.width/img.height - (i ? 16/9 : 9/16)) < .01 &&
        Math.abs(img.left-label.left)<1 && Math.abs(img.width-label.width)<1 &&
        Math.abs(img.left+img.width/2-innerWidth/2)<1;
    }, index)).toBe(true);
  }
});
