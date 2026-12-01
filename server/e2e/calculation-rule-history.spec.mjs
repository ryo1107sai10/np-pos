import {test,expect} from '@playwright/test';
import {apply,createDemo,businessDate} from '../../docs/engine.mjs';
import {getCalculationSettings} from '../../docs/calculation-settings.mjs';
for(const width of [1440,390])test(`future calculation rules are configurable and inspectable at ${width}px`,async({page})=>{
 await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:8120/')?route.continue():route.abort());await page.setViewportSize({width,height:920});const at=Date.now();let s=apply(createDemo('closed',at),{type:'open',openingCash:20000},at),future=businessDate(at+86400000),old=getCalculationSettings(s).serviceRateBps;
 await page.addInitScript(value=>{if(!localStorage.getItem('np-pos.demo.v1'))localStorage.setItem('np-pos.demo.v1',value);},JSON.stringify(s));const errors=[];page.on('pageerror',error=>errors.push(error.message));await page.goto('/#floor');const modal=page.locator('#dialog');
 const edit=async()=>{await page.locator('#workspace-menu-toggle').click();await page.locator('[data-action=calculation-settings]').click();};await edit();await modal.locator('[name=calculationEffectiveFrom]').fill(future);await modal.locator('[name=serviceRate]').fill('7.5');await modal.locator('[name=reason]').fill('来週のサービス料変更');await modal.getByRole('button',{name:'計算設定を保存',exact:true}).click();await expect(modal).not.toBeVisible();
 const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('np-pos.demo.v1')));expect(saved.calculationRuleHistory.versions[0].effectiveFrom).toBe(future);expect(saved.calculationRuleHistory.versions[0].settings.serviceRateBps).toBe(750);expect(getCalculationSettings(saved).serviceRateBps).toBe(old);
 await edit();await expect(modal.getByText(/将来適用予定/)).toBeVisible();await modal.getByText(/将来適用予定/).click();await expect(modal.getByText(/来週のサービス料変更/)).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBeTruthy();expect(errors).toEqual([]);
});
