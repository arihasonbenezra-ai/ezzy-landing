// Run with node --test homepage.test.cjs and playwright-core on NODE_PATH.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {chromium} = require('playwright-core');

async function homepage(t,settings){
  const browser = await chromium.launch({executablePath: process.env.CHROME_PATH});
  t.after(() => browser.close());
  const page = await browser.newPage(settings);
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const file = url.pathname === '/' ? '/index.html' : url.pathname;
    if (url.hostname !== 'ezzy.test' || !['/index.html','/favicon.svg','/home.css','/face.js','/face.css','/ari.jpg'].includes(file)) return route.abort();
    return route.fulfill({path: __dirname + file});
  });
  return page;
}

test('The coaching example and signup links work across screen sizes', async t => {
  const page = await homepage(t,{reducedMotion:'reduce'});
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

test('The feature link, expandable plan details and founder story work on desktop and mobile',async t=>{
  const page = await homepage(t,{reducedMotion:'reduce'});
  for (const width of [1440,801,390,320]) {
    await page.setViewportSize({width,height:844});
    await page.goto('https://ezzy.test/');
    await page.getByRole('link',{name:'How it works'}).click();
    assert.equal(new URL(page.url()).hash,'#how');
    assert.ok(Math.abs(await page.locator('#features').evaluate(el=>el.getBoundingClientRect().top))<2);
    await page.getByRole('link',{name:'Pricing'}).click();
    const comparison = page.locator('#plans .compare');
    const advice = page.locator('#plans details > p');
    assert.ok(await comparison.isHidden());
    assert.ok(await advice.isHidden());
    assert.ok(await page.locator('.plans .plan-detail').isVisible());
    await page.getByText('Compare all plan features',{exact:true}).press('Enter');
    assert.ok(await comparison.isVisible());
    assert.deepEqual(await comparison.locator('h3').allTextContents(),['Free','Resume Review','Career']);
    await page.getByText('How can I check Ezzy’s advice?',{exact:true}).click();
    assert.ok(await advice.isVisible());
    assert.equal(await page.evaluate(()=>document.body.scrollWidth),width);
    assert.match(await page.locator('#founder').innerText(),/I wanted more people to have someone who asks that question/);
    assert.equal(await page.locator('.founder-signature').innerText(),'Ari B. - Founder, Meet Ezzy');
  }
});

async function brainPage(t, mobile=false){
  const page = await homepage(t, {
    viewport:mobile ? {width:390,height:844} : {width:1440,height:900},
    hasTouch:mobile, isMobile:mobile, reducedMotion:'no-preference'
  });
  await page.clock.install({time:new Date('2026-01-01T00:00:00Z')});
  await page.clock.pauseAt(new Date('2026-01-01T00:00:01Z'));
  await page.goto('https://ezzy.test/#career-brain');
  await page.waitForSelector('.brain-visual:not([data-offscreen])');
  return page;
}

async function checkBrain(page,index,motion=true){
  const names=['Your experience','Your accomplishments','Your interview history','Your career goals','Your preferences'];
  const poses=['thinking','delighted','listening','encouraging','curious'];
  const current = await page.evaluate(()=>{
    const selected = [...document.querySelectorAll('.brain-options [aria-pressed=true]')];
    const lines = [...document.querySelectorAll('.connections path')];
    const captions = [...document.querySelectorAll('.brain-caption [aria-hidden=false]')];
    return {
      selected:selected.map(el=>el.textContent),
      description:selected[0].getAttribute('aria-describedby'),
      captions:captions.map(el=>el.id),
      pose:document.querySelector('.brain-face').dataset.expression,
      lines:lines.flatMap((el,i)=>el.classList.contains('active') ? [i] : []),
      animated:lines.flatMap((el,i)=>getComputedStyle(el).animationName==='connect' ? [i] : []),
      dashed:lines.flatMap((el,i)=>getComputedStyle(el).strokeDasharray!=='none' ? [i] : [])
    };
  });
  assert.deepEqual(current.selected,[names[index]]);
  assert.equal(current.pose,poses[index]);
  assert.deepEqual(current.lines,[index]);
  assert.deepEqual(current.captions,[current.description]);
  assert.deepEqual(current.animated,motion ? [index] : []);
  assert.deepEqual(current.dashed,current.animated);
}

test('Career Brain rotates one category at a time, pausing offscreen and for reduced motion', async t=>{
  const page = await brainPage(t);
  const bounds = () => page.locator('.brain-section, .brain-visual, .brain-options button, .brain-caption, #plans')
    .evaluateAll(els=>els.map(el=>el.getBoundingClientRect().toJSON()));
  const start = await bounds();
  for(let i=0;i<5;i++){
    await page.clock.runFor(3999);
    await checkBrain(page,i);
    assert.deepEqual(await bounds(),start);
    await page.clock.runFor(1);
    await checkBrain(page,(i+1)%5);
  }
  await page.clock.runFor(1500);
  await page.evaluate(()=>scrollTo(0,0));
  await page.waitForSelector('.brain-visual[data-offscreen]');
  await page.clock.runFor(10500);
  await checkBrain(page,0);
  await page.locator('.brain-visual').evaluate(el=>el.scrollIntoView());
  await page.waitForSelector('.brain-visual:not([data-offscreen])');
  await page.clock.runFor(2499);
  await checkBrain(page,0);
  await page.clock.runFor(1);
  await checkBrain(page,1);
  // Let Chrome deliver the change event before advancing the simulated clock.
  await page.evaluate(()=>{
    window.motionChanged = new Promise(resolve=>{
      matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change',()=>resolve(),{once:true});
    });
  });
  await page.emulateMedia({reducedMotion:'reduce'});
  await page.evaluate(()=>window.motionChanged);
  await page.clock.runFor(8500);
  await checkBrain(page,1,false);
  await page.getByRole('button',{name:'Your preferences'}).click();
  await checkBrain(page,4,false);
});

test('Hover holds the selection across the diagram, and keyboard focus suspends cycling',async t=>{
  const page = await brainPage(t);
  await page.getByRole('button',{name:'Your interview history'}).hover();
  await checkBrain(page,2);
  await page.locator('.brain-face').hover();
  await page.clock.runFor(9000);
  await checkBrain(page,2);
  await page.mouse.move(10,10);
  await page.clock.runFor(4000);
  await checkBrain(page,3);
  await page.locator('.brain-options button').first().focus();
  await page.keyboard.press('ArrowLeft');
  await checkBrain(page,4);
  await page.keyboard.press('ArrowDown');
  await checkBrain(page,0);
  await page.keyboard.press('End');
  await checkBrain(page,4);
  await page.keyboard.press('Home');
  await page.keyboard.press('Tab');
  await page.clock.runFor(6000);
  await checkBrain(page,1);
  await page.keyboard.press('ArrowRight');
  await checkBrain(page,2);
  await page.evaluate(()=>document.activeElement.blur());
  await page.clock.runFor(4000);
  await checkBrain(page,3);
});

test('Touch selects a category for four seconds without a sticky hover',async t=>{
  const page = await brainPage(t,true);
  await page.clock.runFor(3200);
  await page.getByRole('button',{name:'Your career goals'}).tap();
  await checkBrain(page,3);
  await page.clock.runFor(3999);
  await checkBrain(page,3);
  await page.clock.runFor(1);
  await checkBrain(page,4);
});
