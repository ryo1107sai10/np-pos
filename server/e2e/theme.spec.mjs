import {test,expect} from '@playwright/test';

async function ratio(page,foreground,background){
  return page.evaluate(([fg,bg])=>{
    const a=document.querySelector(fg),b=document.querySelector(bg);
    if(!a||!b)return 0;
    const luminance=color=>{
      const numbers=color.match(/[\d.]+/g)?.slice(0,3).map(value=>Number(value)/255)??[];
      if(numbers.length!==3)return 0;
      return numbers.map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4)
        .reduce((sum,value,index)=>sum+value*[.2126,.7152,.0722][index],0);
    };
    const color=luminance(getComputedStyle(a).color),surface=luminance(getComputedStyle(b).backgroundColor);
    return (Math.max(color,surface)+.05)/(Math.min(color,surface)+.05);
  },[foreground,background]);
}

test('device theme controls persist, follow system and preserve dark text contrast',async({page})=>{
  await page.route('**/*',route=>route.request().url().startsWith('http://127.0.0.1:8120/')?route.continue():route.abort());
  await page.emulateMedia({colorScheme:'light'});
  await page.goto('/#floor');
  const root=page.locator('html');
  await expect(root).toHaveAttribute('data-theme','light');
  const initial=await page.evaluate(()=>localStorage.getItem('np-pos.demo.v1'));
  await page.getByRole('button',{name:'メニューを開く',exact:true}).click();
  await page.locator('.np-theme-options label').filter({has:page.locator('[name=np-theme][value=dark]')}).click({timeout:5000});
  await expect(root).toHaveAttribute('data-theme','dark');
  await expect(page.locator('[name=np-theme][value=dark]')).toBeChecked();
  await page.getByRole('button',{name:'メニューを閉じる'}).click();
  expect(await ratio(page,'.seat-available .seat-name','.seat-available')).toBeGreaterThan(4.5);
  expect(await ratio(page,'.seat-available .seat-area','.seat-available')).toBeGreaterThan(4.5);
  expect(await ratio(page,'.metric-title','.metrics')).toBeGreaterThan(4.5);
  expect(await page.evaluate(()=>localStorage.getItem('np-pos.demo.v1'))).toBe(initial);
  await page.getByRole('button',{name:'来店登録',exact:true}).click();
  expect(await ratio(page,'#dialog .field','#dialog')).toBeGreaterThan(4.5);
  expect(await ratio(page,'#dialog input[name=guests]','#dialog input[name=guests]')).toBeGreaterThan(4.5);
  await page.getByRole('button',{name:'閉じる',exact:true}).click();
  await page.reload();
  await expect(root).toHaveAttribute('data-theme','dark');
  await page.goto('/#reports');
  await expect(page.getByRole('heading',{name:'日報',exact:true})).toBeVisible();
  expect(await ratio(page,'.lr-panel-head h2','.lr-panel')).toBeGreaterThan(4.5);
  await page.setViewportSize({width:390,height:844});
  await page.goto('/#floor');
  await page.getByRole('button',{name:'メニューを開く',exact:true}).click();
  await expect(page.locator('.np-theme-switch')).toBeVisible();
  await page.locator('.np-theme-options label').filter({has:page.locator('[name=np-theme][value=light]')}).click({timeout:5000});
  await expect(root).toHaveAttribute('data-theme','light');
  await page.locator('.np-theme-options label').filter({has:page.locator('[name=np-theme][value=system]')}).click({timeout:5000});
  await expect(root).toHaveAttribute('data-theme-preference','system');
  await page.emulateMedia({colorScheme:'dark'});
  await expect(root).toHaveAttribute('data-theme','dark');
  await page.emulateMedia({colorScheme:'light'});
  await expect(root).toHaveAttribute('data-theme','light');
});
