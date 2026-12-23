// Run with node --test homepage.test.cjs and playwright-core on NODE_PATH.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {chromium} = require('playwright-core');

test('The coaching example and signup links work across screen sizes', async t => {
  const browser = await chromium.launch({executablePath: process.env.CHROME_PATH});
  t.after(() => browser.close());
  const page = await browser.newPage({reducedMotion:'reduce'});
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const file = url.pathname === '/' ? '/index.html' : url.pathname;
    if (url.hostname !== 'ezzy.test' || !['/index.html','/favicon.svg','/home.css','/face.js','/face.css','/ari.jpg'].includes(file)) return route.abort();
    return route.fulfill({path: __dirname + file});
  });
  await page.goto('https://ezzy.test/');
  assert.equal(await page.locator('h1').count(), 1);
  assert.equal(await page.locator('a[href="https://app.meetezzy.com"]').count(), 3);
  assert.deepEqual(await page.locator('#plans a').evaluateAll(links=>links.map(a=>a.href)),[
    'https://app.meetezzy.com/','https://app.meetezzy.com/?choose=resume_review','https://app.meetezzy.com/?choose=career'
  ]);
  for (const width of [1440,1024,801,768,390,320]) {
    await page.setViewportSize({width,height:900});
    assert.ok(await page.getByRole('link',{name:'Career Brain',exact:true}).isVisible());
    const next = page.locator('.controls button').last();
    for (let step=1; step<=4; step++) {
      assert.equal(await page.locator('article:visible').count(), 1);
      const pose = ['default','thinking','curious','listening'][step-1];
      assert.equal(await page.locator('.friend').getAttribute('data-expression'),pose);
      assert.equal(await page.locator('.controls span').textContent(), step+' of 4');
      assert.equal(await page.evaluate(() => document.body.scrollWidth), width);
      await next.click();
    }
    await page.getByRole('button',{name:'Previous example step'}).click();
    assert.equal(await page.locator('article:visible h3').textContent(), 'Mock interview');
    await next.click();
    for(const tab of await page.getByRole('tab').all()){
      await tab.click();
      assert.equal(await page.getByRole('tabpanel').count(),1);
      assert.equal(await page.evaluate(()=>document.body.scrollWidth),width);
    }
  }
  await page.getByRole('tab',{name:'Find your fit'}).focus();
  await page.keyboard.press('End');
  assert.equal(await page.getByRole('tab',{name:'Practice your answers'}).getAttribute('aria-selected'),'true');
  await page.getByRole('button',{name:'Your accomplishments',exact:true}).click();
  assert.equal(await page.locator('.connections path').nth(1).getAttribute('class'),'active');
  assert.match(await page.locator('.brain-caption').innerText(),/confirm/);
  const contrast=await page.locator('header .button').evaluate(el=>{
    const s=getComputedStyle(el);
    const rgb=c=>c.match(/\d+/g).slice(0,3).map(Number).map(n=>{n/=255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4});
    const luminance=c=>rgb(c).reduce((sum,n,i)=>sum+n*[.2126,.7152,.0722][i],0);
    return (luminance(s.color)+.05)/(luminance(s.backgroundColor)+.05);
  });
  assert.ok(contrast>=4.5);
  await page.emulateMedia({media:'print'});
  assert.equal(await page.locator('header .button').evaluate(el=>getComputedStyle(el).color),'rgb(255, 255, 255)');

});
