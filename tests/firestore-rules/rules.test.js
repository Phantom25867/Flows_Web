// Firestore güvenlik kuralları testleri. Çalıştırma: npm test (emülatörü kendisi açar).
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, deleteDoc, serverTimestamp, writeBatch, deleteField } from 'firebase/firestore';

let env;

before(async () => {
  env = await initializeTestEnvironment({
    projectId: 'demo-flows',
    firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8') },
  });
});

after(async () => {
  await env.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
});

const alice = () => env.authenticatedContext('alice').firestore();
const bob = () => env.authenticatedContext('bob').firestore();
const anon = () => env.unauthenticatedContext().firestore();

const meta = (by = 'android') => ({ updatedAt: serverTimestamp(), updatedBy: by });

function tx(overrides = {}) {
  return {
    id: 'tx1',
    title: 'Market',
    amount: 145.5,
    currencyCode: 'TRY',
    type: 'EXPENSE',
    categoryId: 'exp_dining',
    subCategoryId: null,
    accountId: 'default',
    timestamp: 1765650000000,
    note: '',
    paymentMethod: 'CREDIT_CARD',
    isAiScanned: false,
    isRecurring: false,
    recurringPeriod: null,
    recurringDayOfWeek: 1,
    recurringDayOfMonth: 1,
    recurringId: null,
    ...meta(),
    ...overrides,
  };
}

const txRef = (db, uid = 'alice', id = 'tx1') => doc(db, 'users', uid, 'transactions', id);

// ---------- Erişim ----------

test('kullanıcı kendi işlemini yazıp okuyabilir ve silebilir', async () => {
  await assertSucceeds(setDoc(txRef(alice()), tx()));
  await assertSucceeds(getDoc(txRef(alice())));
  await assertSucceeds(deleteDoc(txRef(alice())));
});

test('başka kullanıcının verisine erişilemez', async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(txRef(ctx.firestore()), { id: 'tx1' });
  });
  await assertFails(getDoc(txRef(bob())));
  await assertFails(setDoc(txRef(bob()), tx()));
  await assertFails(deleteDoc(txRef(bob())));
});

test('giriş yapmamış kullanıcı hiçbir şeye erişemez', async () => {
  await assertFails(getDoc(txRef(anon())));
  await assertFails(setDoc(txRef(anon()), tx()));
  await assertFails(getDoc(doc(anon(), 'users', 'alice')));
});

test('tanımlanmamış yollar kapalı', async () => {
  await assertFails(setDoc(doc(alice(), 'other', 'x'), { a: 1 }));
  await assertFails(setDoc(doc(alice(), 'users', 'alice', 'unknown', 'x'), { a: 1 }));
});

// ---------- İşlem doğrulama ----------

test('web, android ve ios kaynaklı işlem kabul edilir', async () => {
  await assertSucceeds(setDoc(txRef(alice()), tx({ updatedBy: 'web' })));
  await assertSucceeds(setDoc(txRef(alice()), tx({ updatedBy: 'ios' })));
  await assertSucceeds(setDoc(txRef(alice(), 'alice', 'tx2'), tx({
    id: 'tx2', type: 'INCOME', categoryId: 'inc_salary', amount: 48500, isRecurring: true,
    recurringPeriod: 'MONTHLY', recurringDayOfMonth: 15, recurringId: 'r1', subCategoryId: 'inc_salary_main',
  })));
});

test('hatalı işlemler reddedilir', async () => {
  const bad = [
    tx({ amount: -5 }),
    tx({ amount: '100' }),
    tx({ currencyCode: 'try' }),
    tx({ type: 'GIFT' }),
    tx({ categoryId: '' }),
    tx({ paymentMethod: 'Kredi Kartı' }),
    tx({ recurringPeriod: 'YEARLY' }),
    tx({ recurringDayOfMonth: 32 }),
    tx({ timestamp: '2026-12-13' }),
    tx({ id: 'baska' }),
    tx({ updatedBy: 'desktop' }),
    tx({ updatedAt: 123 }),
    tx({ receiptUri: 'content://x' }),
    tx({ title: 'x'.repeat(201) }),
  ];
  for (const t of bad) {
    await assertFails(setDoc(txRef(alice()), t));
  }
  const missing = tx();
  delete missing.note;
  await assertFails(setDoc(txRef(alice()), missing));
});

test('eski web biçimindeki işlem reddedilir', async () => {
  await assertFails(setDoc(txRef(alice()), {
    id: 'tx1', type: 'EXPENSE', title: 'Market', category: 'Beslenme', amount: 10,
    paymentMethod: 'Kredi Kartı', date: '2026-12-13',
  }));
});

// ---------- Profil ----------

test('profil: android biçimi kabul, yetki alanı reddedilir', async () => {
  const ref = doc(alice(), 'users', 'alice');
  await assertSucceeds(setDoc(ref, {
    uid: 'alice', email: 'a@example.com', displayName: 'A',
    createdAt: serverTimestamp(), lastLoginAt: serverTimestamp(),
  }, { merge: true }));
  await assertSucceeds(setDoc(ref, { cloudMigratedAt: serverTimestamp() }, { merge: true }));
  await assertFails(setDoc(ref, { role: 'admin' }, { merge: true }));
  await assertFails(setDoc(doc(alice(), 'users', 'alice2'), { uid: 'alice2' }));
  // deletingAt yazılmadan profil silinemez.
  await assertFails(deleteDoc(ref));
});

test('profil: ad, soyad ve fotoğraf', async () => {
  const ref = doc(alice(), 'users', 'alice');
  const photo = 'data:image/jpeg;base64,' + 'A'.repeat(1000);
  await assertSucceeds(setDoc(ref, { uid: 'alice', firstName: 'Ali', lastName: 'Veli', displayName: 'Ali Veli' }, { merge: true }));
  await assertSucceeds(setDoc(ref, { uid: 'alice', photoData: photo }, { merge: true }));
  await assertSucceeds(setDoc(ref, { uid: 'alice', photoData: deleteField() }, { merge: true }));
  await assertFails(setDoc(ref, { uid: 'alice', photoData: 'https://example.com/a.jpg' }, { merge: true }));
  await assertFails(setDoc(ref, { uid: 'alice', photoData: 'data:image/jpeg;base64,' + 'A'.repeat(200001) }, { merge: true }));
  await assertFails(setDoc(ref, { uid: 'alice', firstName: 'x'.repeat(101) }, { merge: true }));
});

// ---------- Kategoriler ----------

test('özel kategori ve alt kategori', async () => {
  const db = alice();
  await assertSucceeds(setDoc(doc(db, 'users/alice/categories/c1'), {
    id: 'c1', type: 'EXPENSE', name: 'Kedi', iconName: 'pets', colorHex: '#FF10B981', sortOrder: 20, ...meta('web'),
  }));
  await assertSucceeds(setDoc(doc(db, 'users/alice/subcategories/s1'), {
    id: 's1', parentCategoryId: 'exp_dining', name: 'Kahve', iconName: 'coffee', sortOrder: 3, ...meta(),
  }));
  await assertFails(setDoc(doc(db, 'users/alice/categories/c2'), {
    id: 'c2', type: 'EXPENSE', name: '', iconName: 'pets', colorHex: '#FF10B981', sortOrder: 1, ...meta(),
  }));
  await assertFails(setDoc(doc(db, 'users/alice/categories/c3'), {
    id: 'c3', type: 'EXPENSE', name: 'X', iconName: 'pets', colorHex: 'red', sortOrder: 1, ...meta(),
  }));
});

// ---------- Bütçe ve birikim ----------

test('bütçe belgesi yalnızca "current" olabilir', async () => {
  const body = {
    categoryLimits: { exp_dining: 5000, exp_transport: 2000 },
    savingsTarget: 100000, savingsCurrent: 2500, ...meta(),
  };
  await assertSucceeds(setDoc(doc(alice(), 'users/alice/budget/current'), body));
  await assertFails(setDoc(doc(alice(), 'users/alice/budget/other'), body));
  await assertFails(setDoc(doc(alice(), 'users/alice/budget/current'), { ...body, savingsTarget: -1 }));
  await assertFails(deleteDoc(doc(alice(), 'users/alice/budget/current')));
});

test('birikim katkısı', async () => {
  await assertSucceeds(setDoc(doc(alice(), 'users/alice/savingsContributions/k1'), {
    id: 'k1', amount: 500, timestamp: 1765650000000, ...meta(),
  }));
  await assertFails(setDoc(doc(alice(), 'users/alice/savingsContributions/k2'), {
    id: 'k2', amount: 500, ...meta(),
  }));
});

// ---------- Ayarlar ----------

test('ortak ayarlar merge ile kısmen yazılabilir', async () => {
  const ref = doc(alice(), 'users/alice/settings/preferences');
  await assertSucceeds(setDoc(ref, { mainCurrency: 'EUR', budgetStartDay: 15, ...meta('web') }, { merge: true }));
  await assertSucceeds(setDoc(ref, { language: 'tr', ...meta() }, { merge: true }));
  await assertFails(setDoc(ref, { budgetStartDay: 29, ...meta() }, { merge: true }));
  await assertFails(setDoc(ref, { storyHorizonDays: 2, ...meta() }, { merge: true }));
  await assertFails(setDoc(ref, { isDarkTheme: true, ...meta() }, { merge: true }));
  await assertFails(setDoc(ref, { currency: '₺', ...meta() }, { merge: true }));
  await assertFails(setDoc(ref, { language: 'en' }, { merge: true }));
});

test('ana para birimi değişimi tek toplu yazımda geçer', async () => {
  const db = alice();
  const batch = writeBatch(db);
  batch.set(doc(db, 'users/alice/settings/preferences'), { mainCurrency: 'USD', ...meta('web') }, { merge: true });
  batch.set(doc(db, 'users/alice/budget/current'), {
    categoryLimits: { exp_dining: 150 }, savingsTarget: 3000, savingsCurrent: 75, ...meta('web'),
  });
  batch.set(doc(db, 'users/alice/savingsContributions/k1'), { id: 'k1', amount: 15, timestamp: 1, ...meta('web') });
  await assertSucceeds(batch.commit());
});

// ---------- Transferler ----------

test('transfer: alan hesap ve tutar zorunlu', async () => {
  const transfer = (o = {}) => tx({
    type: 'TRANSFER', categoryId: 'transfer', accountId: 'default',
    transferToAccountId: 'acc_usd', transferToAmount: 10.5, ...o,
  });
  await assertSucceeds(setDoc(txRef(alice()), transfer()));
  await assertFails(setDoc(txRef(alice()), transfer({ transferToAccountId: '' })));
  await assertFails(setDoc(txRef(alice()), transfer({ transferToAmount: -1 })));
  const noTarget = transfer();
  delete noTarget.transferToAccountId;
  await assertFails(setDoc(txRef(alice()), noTarget));
  // Gelir/giderde transfer alanları ya yoktur ya null'dır.
  await assertSucceeds(setDoc(txRef(alice()), tx({ transferToAccountId: null, transferToAmount: null })));
  await assertFails(setDoc(txRef(alice()), tx({ transferToAccountId: 'acc_usd', transferToAmount: 5 })));
});

// ---------- Hesaplar ----------

function account(o = {}) {
  return {
    id: 'acc1', name: 'Banka', type: 'BANK', currencyCode: 'USD', openingBalance: -250.5,
    colorHex: '#10B981', sortOrder: 1, isArchived: false, createdAt: 1765650000000, ...meta('ios'), ...o,
  };
}

test('hesap: geçerli hesap yazılır, hatalılar reddedilir', async () => {
  const ref = doc(alice(), 'users/alice/accounts/acc1');
  await assertSucceeds(setDoc(ref, account()));
  await assertSucceeds(setDoc(doc(alice(), 'users/alice/accounts/default'), account({ id: 'default', name: '' })));
  for (const bad of [
    account({ type: 'WALLET' }),
    account({ currencyCode: 'usd' }),
    account({ openingBalance: '5' }),
    account({ colorHex: 'green' }),
    account({ isArchived: 'no' }),
    account({ id: 'x' }),
    account({ name: 'x'.repeat(61) }),
  ]) {
    await assertFails(setDoc(ref, bad));
  }
  await assertFails(setDoc(doc(alice(), 'users/alice/accounts/default'), account({ id: 'default', isArchived: true })));
  await assertSucceeds(deleteDoc(ref));
  await assertFails(deleteDoc(doc(alice(), 'users/alice/accounts/default')));
});

// ---------- Yatırımlar ----------

test('yatırım varlığı ve alım/satım', async () => {
  const db = alice();
  const asset = {
    id: 'a1', kind: 'GOLD', source: 'ALTINKAYNAK', symbol: 'tr_quarter', name: '', unit: 'PIECE',
    currencyCode: 'TRY', sortOrder: 0, createdAt: 1765650000000, ...meta(),
  };
  await assertSucceeds(setDoc(doc(db, 'users/alice/assets/a1'), asset));
  await assertFails(setDoc(doc(db, 'users/alice/assets/a1'), { ...asset, kind: 'BOND' }));
  await assertFails(setDoc(doc(db, 'users/alice/assets/a1'), { ...asset, source: 'BINANCE' }));
  const trade = {
    id: 't1', assetId: 'a1', side: 'BUY', quantity: 2, unitPrice: 5400, timestamp: 1765650000000,
    accountId: 'default', cashAmount: 10800, note: '', ...meta('web'),
  };
  await assertSucceeds(setDoc(doc(db, 'users/alice/assetTrades/t1'), trade));
  await assertSucceeds(setDoc(doc(db, 'users/alice/assetTrades/t1'), { ...trade, accountId: null, cashAmount: null }));
  await assertFails(setDoc(doc(db, 'users/alice/assetTrades/t1'), { ...trade, side: 'HOLD' }));
  await assertFails(setDoc(doc(db, 'users/alice/assetTrades/t1'), { ...trade, quantity: 0 }));
  await assertSucceeds(deleteDoc(doc(db, 'users/alice/assetTrades/t1')));
  await assertSucceeds(deleteDoc(doc(db, 'users/alice/assets/a1')));
});

// ---------- Hesap silme ----------

test('hesap silme: deletingAt sonrası her şey silinebilir', async () => {
  const db = alice();
  const profile = doc(db, 'users/alice');
  await assertSucceeds(setDoc(profile, { uid: 'alice', email: 'a@example.com' }));
  await assertSucceeds(setDoc(doc(db, 'users/alice/accounts/default'), account({ id: 'default' })));
  await assertSucceeds(setDoc(doc(db, 'users/alice/budget/current'), {
    categoryLimits: {}, savingsTarget: 0, savingsCurrent: 0, ...meta(),
  }));
  await assertSucceeds(setDoc(doc(db, 'users/alice/settings/preferences'), { mainCurrency: 'TRY', ...meta() }, { merge: true }));
  await assertFails(deleteDoc(doc(db, 'users/alice/settings/preferences')));

  await assertSucceeds(setDoc(profile, { deletingAt: serverTimestamp() }, { merge: true }));
  await assertSucceeds(deleteDoc(doc(db, 'users/alice/accounts/default')));
  await assertSucceeds(deleteDoc(doc(db, 'users/alice/budget/current')));
  await assertSucceeds(deleteDoc(doc(db, 'users/alice/settings/preferences')));
  await assertSucceeds(deleteDoc(profile));
  // Başkası silemez.
  await assertFails(deleteDoc(doc(bob(), 'users/alice')));
});
