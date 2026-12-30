// Калькулятор прибутку продавця. Усі розрахунки йдуть у браузері, дані нікуди не надсилаються.
// Правила звірено з довідками Rozetka і Prom 30.12.2026.
(() => {
  // Rozetka: 40% комісії обкладається ПДВ 20% (sellerhelp.rozetka.com.ua, «Баланс магазину»)
  const ROZETKA_VAT = 0.4 * 0.2;
  const ROZETKA_MONTHLY = 120;
  // Prom: режим змінює єдину комісію; на частину ціни понад 10 000 грн діє знижена ставка
  const PROM_LIMIT = 10000;
  const PROM_MODES = {
    economy: { k: 0.5, over: 0.01 },
    normal: { k: 1, over: 0.02 },
    more: { k: 1.25, over: 0.025 },
    turbo: { k: 1.5, over: 0.03 }
  };

  const kop = n => Math.round((n + Number.EPSILON) * 100) / 100;

  function rozetka(v, price = v.price) {
    const fee = price * v.rozetkaRate;
    return [
      ['Комісія Rozetka', fee],
      ['ПДВ на 40% комісії', fee * ROZETKA_VAT],
      ['Приймання оплати', price * v.payRozetka],
      ['Частка абонплати', v.sales > 0 ? ROZETKA_MONTHLY / v.sales : 0]
    ];
  }
  function prom(v, price = v.price) {
    const m = PROM_MODES[v.promMode] || PROM_MODES.normal;
    const fee = Math.min(price, PROM_LIMIT) * v.promRate * m.k + Math.max(0, price - PROM_LIMIT) * m.over;
    return [
      ['Комісія Prom', fee],
      ['Приймання оплати', price * v.payProm],
      ['Частка пакета Prom', v.sales > 0 ? v.promPack / 12 / v.sales : 0]
    ];
  }
  function result(fn, v, price = v.price) {
    const rows = [...fn(v, price), ['Собівартість', v.cost], ['Інші витрати', v.other], ['Податок', price * v.tax]]
      .map(([label, sum]) => [label, kop(sum)]); // рядки чека в копійках мають сходитися з підсумком
    const net = kop(price - rows.reduce((s, r) => s + r[1], 0));
    return { rows, net };
  }
  // Найменша ціна, за якої продаж не збитковий
  function breakEven(fn, v) {
    let lo = 0, hi = Math.max(1000, (v.cost + v.other) * 4);
    for (let i = 0; i < 12 && result(fn, v, hi).net < 0; i++) hi *= 2;
    if (result(fn, v, hi).net < 0) return null;
    for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; result(fn, v, m).net < 0 ? lo = m : hi = m; }
    let best = Math.ceil(hi - 1e-6);
    while (result(fn, v, best).net < 0) best++;
    return best;
  }

  // Читає «1 500», «1500,50», «1.500», «1,500.00», «900 грн», «15%». Незрозуміле або від'ємне число дає NaN.
  function parse(text, isMoney) {
    let t = String(text).replace(/[\s'’]/g, '').replace(/(грн\.?|₴|%)$/i, '');
    if (t === '') return null;
    if (!/^\d[\d.,]*$/.test(t)) return NaN;
    if (/[.,].*[.,]/.test(t) || (isMoney && /^[1-9]\d{0,2}[.,]\d{3}$/.test(t))) {
      const last = Math.max(t.lastIndexOf('.'), t.lastIndexOf(',')), sign = t[last];
      const decimal = t.split(sign).length === 2 && /[.,]/.test(t.slice(0, last));
      const whole = decimal ? t.slice(0, last) : t;
      if (!/^\d{1,3}([.,]\d{3})+$/.test(whole)) return NaN;
      t = whole.replace(/[.,]/g, '') + (decimal ? '.' + t.slice(last + 1) : '');
    }
    const n = Number(t.replace(',', '.'));
    return Number.isFinite(n) ? n : NaN;
  }

  if (typeof module !== 'undefined') { module.exports = { rozetka, prom, result, breakEven, parse }; return; }

  const form = document.getElementById('calc');
  if (!form) return;
  const f = id => document.getElementById(id);
  const RATES = ['rate-rozetka', 'rate-prom', 'pay-rozetka', 'pay-prom', 'tax'];
  const get = id => { const e = f(id); return e ? parse(e.value, !RATES.includes(id)) : null; };
  const bad = id => { const n = get(id); return Number.isNaN(n) || (RATES.includes(id) && n > 100); };
  const num = id => bad(id) ? 0 : get(id) || 0;
  const uah = n => {
    const r = Math.round(n * 100) / 100;
    return r.toLocaleString('uk-UA', { minimumFractionDigits: r % 1 ? 2 : 0, maximumFractionDigits: 2 }).replace('-', '−') + ' грн';
  };
  const pct = n => new Intl.NumberFormat('uk-UA', { maximumFractionDigits: 1 }).format(n * 100).replace('-', '−') + '%';

  const shops = { rozetka: ['Rozetka', rozetka], prom: ['Prom', prom] };

  function read() {
    return {
      price: num('price'), cost: num('cost'), other: num('other'), sales: num('sales'),
      payRozetka: num('pay-rozetka') / 100, payProm: num('pay-prom') / 100, tax: num('tax') / 100,
      rozetkaRate: num('rate-rozetka') / 100, promRate: num('rate-prom') / 100,
      promMode: f('mode-prom')?.value || 'normal', promPack: num('pack-prom')
    };
  }
  // Без ціни, собівартості чи ставки прибуток був би вигаданим, тому просимо їх увести
  function missing(shop) {
    const need = [['price', 'ціну'], ['cost', 'собівартість'], ['rate-' + shop, 'комісію ' + shops[shop][0]]];
    return need.filter(([id]) => get(id) === null || (id === 'price' && get(id) === 0)).map(x => x[1]);
  }
  const list = a => a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' і ' + a[a.length - 1];

  // Назви полів, у яких написано не число
  function wrong(shop) {
    const own = ['price', 'cost', 'rate-' + shop, 'other', 'pay-' + shop, 'tax', 'sales'].concat(shop === 'prom' ? 'pack-prom' : []);
    return own.filter(id => f(id) && bad(id)).map(id => '«' + document.querySelector(`label[for="${id}"]`).textContent.split(',')[0] + '»');
  }

  function draw() {
    const v = read(), nets = {};
    for (const e of form.querySelectorAll('input')) e.setAttribute('aria-invalid', bad(e.id));
    for (const box of document.querySelectorAll('.bill')) {
      const shop = box.dataset.shop, [name, fn] = shops[shop];
      const { rows, net } = result(fn, v);
      const err = wrong(shop), no = err.length ? err : missing(shop), sum = box.querySelector('.sum'), after = box.querySelector('.after');
      const lines = no.length ? ['Ціна для покупця', 'Комісія ' + name, 'Приймання оплати', 'Собівартість'].map(t => [t, null])
        : [['Ціна для покупця', v.price], ...rows.filter(r => r[1] > 0).map(r => [r[0], -r[1]])];
      const dl = box.querySelector('dl');
      dl.textContent = '';
      for (const [label, value] of lines) {
        const d = document.createElement('div'), t = document.createElement('dt'), s = document.createElement('dd');
        t.textContent = label; s.textContent = value === null ? '—' : uah(value); d.append(t, s); dl.append(d);
      }
      sum.classList.toggle('bad', !no.length && net < 0);
      if (no.length) { sum.textContent = '—'; after.textContent = err.length ? `Перевірте ${list(err)}: потрібне число, для відсотків від 0 до 100.` : `Введіть ${list(no)}.`; continue; }
      nets[name] = net;
      sum.textContent = uah(net);
      const be = breakEven(fn, v);
      after.textContent = `Це ${pct(net / v.price)} від ціни.`
        + (be === null ? ' За таких ставок вийти в нуль неможливо.' : be > 0 ? ` За цієї ставки не продавайте дешевше ніж за ${uah(be)}, щоб не втратити гроші.` : '')
        + (shop === 'prom' && v.promPack > 0 && !v.sales ? ' Пакет не враховано: вкажіть продажі на місяць.' : '');
    }
    const vd = document.querySelector('.verdict');
    if (vd) {
      const d = kop(nets.Rozetka - nets.Prom);
      vd.textContent = !('Rozetka' in nets && 'Prom' in nets) ? '' : d === 0 ? 'На обох майданчиках ви заробите однаково.'
        : `За цих ставок на ${d > 0 ? 'Rozetka' : 'Prom'} з одного продажу залишиться на ${uah(Math.abs(d))} більше.`;
    }
  }
  const cat = f('cat-prom');
  if (cat) cat.addEventListener('change', () => { if (cat.value) f('rate-prom').value = cat.value; draw(); });
  f('rate-prom')?.addEventListener('input', () => { if (cat && cat.value !== f('rate-prom').value) cat.value = ''; });
  form.addEventListener('submit', e => e.preventDefault());
  form.addEventListener('input', draw);
  draw();
})();
