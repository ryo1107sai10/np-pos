import {test,expect} from '@playwright/test';
for(const width of [320,390])test(`touch targets, keyboard and reduced-motion controls on ${width}px`,async({page,baseURL})=>{
 await page.route('**/*',r=>r.request().url().startsWith(`${baseURL}/`)?r.continue():r.abort());
 await page.setViewportSize({width,height:844});await page.emulateMedia({reducedMotion:'reduce',contrast:'more'});await page.goto('/#floor');
 const errors=await page.locator('button.btn:visible,button.icon-btn:visible,.workspace-menu-trigger:visible,.nav-link:visible').evaluateAll(els=>els.filter(el=>!el.disabled).map(el=>({text:el.textContent.trim(),w:el.clientWidth,h:el.clientHeight,cw:el.getBoundingClientRect().width,ch:el.getBoundingClientRect().height})).filter(el=>el.cw<47.5||el.ch<47.5));
 expect(errors).toEqual([]);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();
 await page.keyboard.press('Tab');await expect(page.getByRole('link',{name:'メインへ移動'})).toBeFocused();
 await page.keyboard.press('Enter');await expect(page.locator('#workspace')).toBeFocused();
 await page.getByRole('button',{name:'メニューを開く'}).click();await expect(page.getByRole('dialog',{name:'メニュー'})).toBeVisible();
 await page.keyboard.press('Escape');await expect(page.getByRole('dialog',{name:'メニュー'})).not.toBeVisible();
});
