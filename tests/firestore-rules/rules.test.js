// Firestore güvenlik kuralları testleri. Çalıştırma: npm test (emülatörü kendisi açar).
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc, setDoc, getDoc, getDocs, deleteDoc, updateDoc, serverTimestamp, writeBatch, deleteField,
  collection, query, where, arrayUnion, arrayRemove, Timestamp,
} from 'firebase/firestore';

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

test('bütçede aylık toplam sınır isteğe bağlıdır', async () => {
  const body = { categoryLimits: {}, savingsTarget: 0, savingsCurrent: 0, ...meta() };
  await assertSucceeds(setDoc(doc(alice(), 'users/alice/budget/current'), { ...body, monthlyLimit: 25000 }));
  await assertSucceeds(setDoc(doc(alice(), 'users/alice/budget/current'), body));
  await assertFails(setDoc(doc(alice(), 'users/alice/budget/current'), { ...body, monthlyLimit: -5 }));
  await assertFails(setDoc(doc(alice(), 'users/alice/budget/current'), { ...body, monthlyLimit: 'çok' }));
});

test('bütçe alan bazında güncellenebilir, limit silinebilir', async () => {
  const ref = doc(alice(), 'users/alice/budget/current');
  await assertSucceeds(setDoc(ref, { categoryLimits: { exp_dining: 500, exp_transport: 300 }, savingsTarget: 1000, savingsCurrent: 0, ...meta() }));
  await assertSucceeds(updateDoc(ref, { 'categoryLimits.exp_dining': 650, ...meta('web') }));
  await assertSucceeds(updateDoc(ref, { 'categoryLimits.exp_transport': deleteField(), ...meta('ios') }));
  await assertFails(updateDoc(ref, { 'categoryLimits.exp_dining': 1, savingsTarget: -1, ...meta() }));
  await assertFails(updateDoc(ref, { savingsTarget: deleteField(), ...meta() }));
  const snap = await getDoc(ref);
  assert.deepStrictEqual(snap.data().categoryLimits, { exp_dining: 650 });
});

test('silinen otomatik tekrar kaydı', async () => {
  const ref = doc(alice(), 'users/alice/autoRecordDismissals/auto_rent_20261201');
  await assertSucceeds(setDoc(ref, { id: 'auto_rent_20261201', ...meta() }));
  await assertSucceeds(getDoc(ref));
  await assertSucceeds(deleteDoc(ref));
  await assertFails(setDoc(doc(alice(), 'users/alice/autoRecordDismissals/rent_20261201'), { id: 'rent_20261201', ...meta() }));
  await assertFails(setDoc(doc(alice(), 'users/alice/autoRecordDismissals/auto_x'), { id: 'auto_y', ...meta() }));
  await assertFails(setDoc(doc(alice(), 'users/alice/autoRecordDismissals/auto_x'), { id: 'auto_x', note: 'a', ...meta() }));
  await assertFails(getDoc(doc(bob(), 'users/alice/autoRecordDismissals/auto_rent_20261201')));
});

test('birikim katkısı', async () => {
  await assertSucceeds(setDoc(doc(alice(), 'users/alice/savingsContributions/k1'), {
    id: 'k1', amount: 500, timestamp: 1765650000000, ...meta(),
  }));
  await assertFails(setDoc(doc(alice(), 'users/alice/savingsContributions/k2'), {
    id: 'k2', amount: 500, ...meta(),
  }));
});

test('birikim katkısı: isteğe bağlı fromBudget yalnız bool olabilir', async () => {
  await assertSucceeds(setDoc(doc(alice(), 'users/alice/savingsContributions/k3'), {
    id: 'k3', amount: 200, timestamp: 1765650000000, fromBudget: false, ...meta(),
  }));
  await assertSucceeds(setDoc(doc(alice(), 'users/alice/savingsContributions/k4'), {
    id: 'k4', amount: 200, timestamp: 1765650000000, fromBudget: true, ...meta('web'),
  }));
  await assertFails(setDoc(doc(alice(), 'users/alice/savingsContributions/k5'), {
    id: 'k5', amount: 200, timestamp: 1765650000000, fromBudget: 'false', ...meta(),
  }));
  await assertFails(setDoc(doc(alice(), 'users/alice/savingsContributions/k6'), {
    id: 'k6', amount: 200, timestamp: 1765650000000, fromBudget: 0, ...meta(),
  }));
  await assertFails(setDoc(doc(alice(), 'users/alice/savingsContributions/k7'), {
    id: 'k7', amount: 200, timestamp: 1765650000000, fromBudget: null, ...meta(),
  }));
  await assertFails(setDoc(doc(bob(), 'users/alice/savingsContributions/k8'), {
    id: 'k8', amount: 200, timestamp: 1765650000000, fromBudget: true, ...meta(),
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

// ---------- Aile bütçesi ----------

const carol = () => env.authenticatedContext('carol').firestore();
const DAY = 24 * 60 * 60 * 1000;

function household(o = {}) {
  return {
    id: 'h1', name: 'Evimiz', ownerUid: 'alice', memberUids: ['alice'], memberNames: { alice: 'Alice' },
    mainCurrency: 'TRY', createdAt: 1765650000000, ...meta('web'), ...o,
  };
}

function invite(o = {}) {
  return {
    code: 'ABC234', householdId: 'h1', createdBy: 'alice', createdAt: Date.now(), expiresAt: Date.now() + 3 * DAY, ...o,
  };
}

async function seedHousehold(o = {}) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'households/h1'), { ...household(o), updatedAt: new Date() });
  });
}

async function seedInvite(o = {}) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), 'invites/ABC234'), invite(o));
  });
}

const familyTx = (o = {}) => tx({ createdBy: 'alice', ...o });

test('aile: kuran kişi tek üye ve yönetici olarak oluşturur', async () => {
  await assertSucceeds(setDoc(doc(alice(), 'households/h1'), household()));
  await assertFails(setDoc(doc(alice(), 'households/h2'), household({ id: 'h2', memberUids: ['alice', 'bob'] })));
  await assertFails(setDoc(doc(alice(), 'households/h3'), household({ id: 'h3', ownerUid: 'bob', memberUids: ['bob'] })));
  await assertFails(setDoc(doc(alice(), 'households/h4'), household({ id: 'h4', name: '' })));
  await assertFails(setDoc(doc(alice(), 'households/h5'), household({ id: 'h5', joinCode: 'ABC234' })));
  await assertFails(setDoc(doc(anon(), 'households/h6'), household({ id: 'h6' })));
});

test('aile: yalnızca üyeler okur, listeleme yalnızca kendi ailesi için', async () => {
  await seedHousehold();
  await assertSucceeds(getDoc(doc(alice(), 'households/h1')));
  await assertFails(getDoc(doc(bob(), 'households/h1')));
  await assertSucceeds(getDocs(query(collection(alice(), 'households'), where('memberUids', 'array-contains', 'alice'))));
  await assertFails(getDocs(collection(bob(), 'households')));
});

test('aile: geçerli davet koduyla katılma', async () => {
  await seedHousehold();
  await seedInvite();
  const ref = doc(bob(), 'households/h1');
  // Kodsuz ya da başkasını ekleyerek katılamaz.
  await assertFails(updateDoc(ref, { memberUids: arrayUnion('bob'), 'memberNames.bob': 'Bob', ...meta('web') }));
  await assertFails(updateDoc(ref, { memberUids: arrayUnion('bob', 'carol'), 'memberNames.bob': 'Bob', joinCode: 'ABC234', ...meta('web') }));
  await assertFails(updateDoc(ref, { memberUids: arrayUnion('bob'), joinCode: 'XYZ999', ...meta('web') }));
  // Katılırken yönetici değiştirilemez.
  await assertFails(updateDoc(ref, { memberUids: arrayUnion('bob'), ownerUid: 'bob', joinCode: 'ABC234', ...meta('web') }));
  await assertSucceeds(updateDoc(ref, { memberUids: arrayUnion('bob'), 'memberNames.bob': 'Bob', joinCode: 'ABC234', ...meta('android') }));
  await assertSucceeds(getDoc(ref));
});

test('aile: kurarken ve katılırken üye adı en çok 100 karakterlik metin', async () => {
  // Kurarken.
  await assertFails(setDoc(doc(alice(), 'households/h2'), household({ id: 'h2', memberNames: { alice: 'x'.repeat(101) } })));
  await assertFails(setDoc(doc(alice(), 'households/h3'), household({ id: 'h3', memberNames: { alice: { ad: 'A' } } })));
  await assertSucceeds(setDoc(doc(alice(), 'households/h4'), household({ id: 'h4', memberNames: { alice: 'x'.repeat(100) } })));
  // Katılırken.
  await seedHousehold();
  await seedInvite();
  const ref = doc(bob(), 'households/h1');
  await assertFails(updateDoc(ref, { memberUids: arrayUnion('bob'), 'memberNames.bob': 'x'.repeat(101), joinCode: 'ABC234', ...meta('web') }));
  await assertFails(updateDoc(ref, { memberUids: arrayUnion('bob'), 'memberNames.bob': 42, joinCode: 'ABC234', ...meta('web') }));
  await assertSucceeds(updateDoc(ref, { memberUids: arrayUnion('bob'), 'memberNames.bob': '', joinCode: 'ABC234', ...meta('ios') }));
});

test('aile: süresi dolmuş ya da başka aileye ait davet geçmez', async () => {
  await seedHousehold();
  await seedInvite({ expiresAt: Date.now() - 1000 });
  await assertFails(updateDoc(doc(bob(), 'households/h1'), { memberUids: arrayUnion('bob'), joinCode: 'ABC234', ...meta('web') }));
  await seedInvite({ householdId: 'h9' });
  await assertFails(updateDoc(doc(bob(), 'households/h1'), { memberUids: arrayUnion('bob'), joinCode: 'ABC234', ...meta('web') }));
});

test('aile: çıkarılan üye kendi açtığı eski kodla geri giremez', async () => {
  // Bob üyeyken kod açmış, sonra yönetici onu çıkarmış.
  await seedHousehold();
  await seedInvite({ createdBy: 'bob' });
  await assertFails(updateDoc(doc(bob(), 'households/h1'), { memberUids: arrayUnion('bob'), 'memberNames.bob': 'Bob', joinCode: 'ABC234', ...meta('web') }));
  // Artık ailede olmayan birinin açtığı kod başkasına da geçmez.
  await assertFails(updateDoc(doc(carol(), 'households/h1'), { memberUids: arrayUnion('carol'), 'memberNames.carol': 'Carol', joinCode: 'ABC234', ...meta('web') }));
  // Ailedeki birinin yeni açtığı kodla geri dönebilir.
  await seedInvite({ createdBy: 'alice' });
  await assertSucceeds(updateDoc(doc(bob(), 'households/h1'), { memberUids: arrayUnion('bob'), 'memberNames.bob': 'Bob', joinCode: 'ABC234', ...meta('web') }));
});

test('aile: en fazla 6 üye', async () => {
  await seedHousehold({ memberUids: ['alice', 'u2', 'u3', 'u4', 'u5', 'u6'] });
  await seedInvite();
  await assertFails(updateDoc(doc(bob(), 'households/h1'), { memberUids: arrayUnion('bob'), joinCode: 'ABC234', ...meta('web') }));
});

test('aile: üye ayrılır, yönetici çıkarır, yöneticilik devredilir', async () => {
  await seedHousehold({ memberUids: ['alice', 'bob', 'carol'], memberNames: { alice: 'A', bob: 'B', carol: 'C' } });
  // Üye başkasını çıkaramaz, yönetici olamaz.
  await assertFails(updateDoc(doc(bob(), 'households/h1'), { memberUids: arrayRemove('carol'), ...meta('web') }));
  await assertFails(updateDoc(doc(bob(), 'households/h1'), { ownerUid: 'bob', ...meta('web') }));
  // Üye başkasının adını değiştiremez, kendi adını değiştirir.
  await assertFails(updateDoc(doc(bob(), 'households/h1'), { 'memberNames.carol': 'X', ...meta('web') }));
  await assertSucceeds(updateDoc(doc(bob(), 'households/h1'), { 'memberNames.bob': 'Bobby', ...meta('web') }));
  // Üye kendisi ayrılır.
  await assertSucceeds(updateDoc(doc(bob(), 'households/h1'), { memberUids: arrayRemove('bob'), 'memberNames.bob': deleteField(), ...meta('web') }));
  await assertFails(getDoc(doc(bob(), 'households/h1')));
  // Yönetici üye çıkarır.
  await assertSucceeds(updateDoc(doc(alice(), 'households/h1'), { memberUids: arrayRemove('carol'), 'memberNames.carol': deleteField(), ...meta('web') }));
  // Kalan tek üye olan yönetici yöneticiliği dışarıdaki birine veremez.
  await assertFails(updateDoc(doc(alice(), 'households/h1'), { ownerUid: 'bob', ...meta('web') }));
});

test('aile: yönetici ayrılırken yöneticiliği devreder', async () => {
  await seedHousehold({ memberUids: ['alice', 'bob'], memberNames: { alice: 'A', bob: 'B' } });
  // Yönetici devretmeden ayrılamaz.
  await assertFails(updateDoc(doc(alice(), 'households/h1'), { memberUids: arrayRemove('alice'), ...meta('web') }));
  await assertSucceeds(updateDoc(doc(alice(), 'households/h1'), {
    memberUids: arrayRemove('alice'), ownerUid: 'bob', 'memberNames.alice': deleteField(), ...meta('web'),
  }));
});

test('aile: yalnızca yönetici siler', async () => {
  await seedHousehold({ memberUids: ['alice', 'bob'] });
  await assertFails(deleteDoc(doc(bob(), 'households/h1')));
  await assertSucceeds(deleteDoc(doc(alice(), 'households/h1')));
});

test('aile işlemleri: üyeler yazar, ekleyen kaydedilir ve değişmez', async () => {
  await seedHousehold({ memberUids: ['alice', 'bob'] });
  const ref = (db) => doc(db, 'households/h1/transactions/tx1');
  await assertSucceeds(setDoc(ref(alice()), familyTx()));
  // Ekleyen başkası gösterilemez, alan zorunlu.
  await assertFails(setDoc(doc(bob(), 'households/h1/transactions/tx2'), familyTx({ id: 'tx2', createdBy: 'alice' })));
  await assertFails(setDoc(doc(bob(), 'households/h1/transactions/tx3'), tx({ id: 'tx3' })));
  // Diğer üye başkasının kaydını okur ama düzenleyemez ve silemez.
  await assertSucceeds(getDoc(ref(bob())));
  await assertFails(setDoc(ref(bob()), familyTx({ amount: 99 })));
  await assertFails(deleteDoc(ref(bob())));
  await assertFails(getDoc(ref(carol())));
  await assertFails(setDoc(doc(carol(), 'households/h1/transactions/tx4'), familyTx({ id: 'tx4', createdBy: 'carol' })));
  // Ekleyen kendi kaydını düzenler; ekleyen değiştirilemez.
  await assertSucceeds(setDoc(ref(alice()), familyTx({ amount: 50 })));
  await assertFails(setDoc(ref(alice()), familyTx({ createdBy: 'bob' })));
});

test('aile işlemleri: üye kendi kaydını, yönetici her kaydı düzenler ve siler', async () => {
  await seedHousehold({ memberUids: ['alice', 'bob', 'carol'] });
  const ref = (db, id) => doc(db, `households/h1/transactions/${id}`);
  await assertSucceeds(setDoc(ref(bob(), 'b1'), familyTx({ id: 'b1', createdBy: 'bob' })));
  await assertSucceeds(setDoc(ref(bob(), 'b1'), familyTx({ id: 'b1', createdBy: 'bob', amount: 12 })));
  // Başka üye dokunamaz.
  await assertFails(setDoc(ref(carol(), 'b1'), familyTx({ id: 'b1', createdBy: 'bob', amount: 13 })));
  await assertFails(deleteDoc(ref(carol(), 'b1')));
  // Yönetici düzenler ve siler; ekleyeni değiştiremez.
  await assertSucceeds(setDoc(ref(alice(), 'b1'), familyTx({ id: 'b1', createdBy: 'bob', amount: 14 })));
  await assertFails(setDoc(ref(alice(), 'b1'), familyTx({ id: 'b1', createdBy: 'alice', amount: 14 })));
  await assertSucceeds(deleteDoc(ref(alice(), 'b1')));
  // Üye kendi kaydını siler.
  await assertSucceeds(setDoc(ref(carol(), 'c1'), familyTx({ id: 'c1', createdBy: 'carol' })));
  await assertSucceeds(deleteDoc(ref(carol(), 'c1')));
});

test('aile: ortak dönem başlangıcı 1-28, yalnızca yönetici değiştirir', async () => {
  await assertSucceeds(setDoc(doc(alice(), 'households/h1'), household({ periodStartDay: 15 })));
  await assertFails(setDoc(doc(alice(), 'households/h2'), household({ id: 'h2', periodStartDay: 29 })));
  await assertFails(setDoc(doc(alice(), 'households/h3'), household({ id: 'h3', periodStartDay: 0 })));
  await assertFails(setDoc(doc(alice(), 'households/h4'), household({ id: 'h4', periodStartDay: '5' })));
  await seedHousehold({ memberUids: ['alice', 'bob'], memberNames: { alice: 'A', bob: 'B' }, periodStartDay: 1 });
  await assertFails(updateDoc(doc(bob(), 'households/h1'), { periodStartDay: 10, ...meta('web') }));
  await assertSucceeds(updateDoc(doc(bob(), 'households/h1'), { 'memberNames.bob': 'Bobby', ...meta('web') }));
  await assertSucceeds(updateDoc(doc(alice(), 'households/h1'), { periodStartDay: 10, ...meta('android') }));
  await assertFails(updateDoc(doc(alice(), 'households/h1'), { periodStartDay: 31, ...meta('android') }));
});

test('aile bütçesi: limitleri yalnızca yönetici yazar ve siler, üyeler okur', async () => {
  await seedHousehold({ memberUids: ['alice', 'bob'] });
  const body = { categoryLimits: { exp_dining: 8000 }, savingsTarget: 0, savingsCurrent: 0, ...meta('ios') };
  await assertSucceeds(setDoc(doc(alice(), 'households/h1/budget/current'), body));
  await assertFails(setDoc(doc(bob(), 'households/h1/budget/current'), body));
  await assertSucceeds(getDoc(doc(bob(), 'households/h1/budget/current')));
  await assertFails(deleteDoc(doc(bob(), 'households/h1/budget/current')));
  await assertFails(setDoc(doc(carol(), 'households/h1/budget/current'), body));
  await assertFails(setDoc(doc(alice(), 'households/h1/budget/other'), body));
  await assertSucceeds(deleteDoc(doc(alice(), 'households/h1/budget/current')));
});

test('aile: ayrılan ve çıkarılan üyenin adı eski üye adı olarak saklanır', async () => {
  await seedHousehold({ memberUids: ['alice', 'bob', 'carol'], memberNames: { alice: 'A', bob: 'B', carol: 'C' } });
  // Ayrılmadan ad saklanamaz; başkasının adı saklanamaz.
  await assertFails(updateDoc(doc(bob(), 'households/h1'), { 'formerNames.bob': 'B', ...meta('web') }));
  await assertFails(updateDoc(doc(bob(), 'households/h1'), { memberUids: arrayRemove('bob'), 'memberNames.bob': deleteField(), 'formerNames.carol': 'C', ...meta('web') }));
  // Üye ayrılırken kendi adını saklar.
  await assertSucceeds(updateDoc(doc(bob(), 'households/h1'), { memberUids: arrayRemove('bob'), 'memberNames.bob': deleteField(), 'formerNames.bob': 'B', ...meta('web') }));
  // Yönetici çıkarırken çıkardığının adını saklar; ad 100 karakteri geçemez.
  await assertFails(updateDoc(doc(alice(), 'households/h1'), { memberUids: arrayRemove('carol'), 'memberNames.carol': deleteField(), 'formerNames.carol': 'x'.repeat(101), ...meta('web') }));
  await assertSucceeds(updateDoc(doc(alice(), 'households/h1'), { memberUids: arrayRemove('carol'), 'memberNames.carol': deleteField(), 'formerNames.carol': 'C', ...meta('web') }));
  // Başka zaman eski adlar değişmez; kurarken eski ad olamaz.
  await assertFails(updateDoc(doc(alice(), 'households/h1'), { 'formerNames.bob': 'Z', ...meta('web') }));
  await assertFails(setDoc(doc(alice(), 'households/h2'), household({ id: 'h2', formerNames: { x: 'X' } })));
  // Geri dönen üye eski adına dokunmadan katılır.
  await seedInvite();
  await assertSucceeds(updateDoc(doc(bob(), 'households/h1'), { memberUids: arrayUnion('bob'), 'memberNames.bob': 'B', joinCode: 'ABC234', ...meta('web') }));
});

test('davet kodu: üye açar, en çok 7 gün, kodu bilen okur, listelenemez', async () => {
  await seedHousehold();
  await assertSucceeds(setDoc(doc(alice(), 'invites/ABC234'), invite()));
  await assertFails(setDoc(doc(alice(), 'invites/ABC235'), invite({ code: 'ABC235', expiresAt: Date.now() + 8 * DAY })));
  await assertFails(setDoc(doc(alice(), 'invites/abc234'), invite({ code: 'abc234' })));
  await assertFails(setDoc(doc(alice(), 'invites/ABCDE0'), invite({ code: 'ABCDE0' })));
  await assertFails(setDoc(doc(bob(), 'invites/BCD234'), invite({ code: 'BCD234', createdBy: 'bob' })));
  await assertSucceeds(getDoc(doc(bob(), 'invites/ABC234')));
  await assertFails(getDocs(collection(bob(), 'invites')));
  await assertFails(deleteDoc(doc(bob(), 'invites/ABC234')));
  await assertSucceeds(deleteDoc(doc(alice(), 'invites/ABC234')));
});

// ---------- Ortak market fiyatları ----------

const TODAY = () => Math.floor(Date.now() / DAY);
const daysAgo = (n) => Timestamp.fromMillis(Date.now() - n * DAY);

function priceReport(id, o = {}) {
  return {
    id, productKey: 'sut-1-l', productName: 'Süt 1 L', price: 30, currency: 'TRY', chain: 'bim',
    storeName: null, city: 'İstanbul', source: 'label', observedAt: Date.now(), createdAt: serverTimestamp(),
    tokens: ['202612:sut', '202612:istanbul:sut'], ...o,
  };
}

function indexDoc(report, count = 1) {
  const key = `${report.chain}__${report.productKey}`;
  return {
    key, chain: report.chain, productKey: report.productKey, productName: report.productName,
    storeName: report.storeName, price: report.price, currency: report.currency,
    lastReportId: report.id, observedAt: report.observedAt, lastAt: serverTimestamp(), count,
  };
}

function credits(o = {}) {
  return {
    earned: 0, spent: 0, dayIndex: 0, dayLabels: 0, monthKey: 0, monthUsed: 0, lastLabelKey: '', ...meta(), ...o,
  };
}

/**
 * Bir etiket ya da fiş kalemi için uygulamaların yazdığı toplu yazım.
 * index: 'create' | 'update' | null, labelKey: etiket anahtarı yazılsın mı, credit: yazılacak hak belgesi ya da null.
 */
function priceBatch(db, uid, id, { report = {}, index = 'create', count = 1, labelKey = true, credit = null, claim = true } = {}) {
  const r = priceReport(id, report);
  const key = `${r.chain}__${r.productKey}`;
  const b = writeBatch(db);
  b.set(doc(db, 'prices', id), r);
  if (claim) b.set(doc(db, 'users', uid, 'priceClaims', id), { reportId: id, source: r.source, createdAt: serverTimestamp() });
  if (index) b.set(doc(db, 'priceIndex', key), indexDoc(r, count));
  if (labelKey) b.set(doc(db, 'users', uid, 'labelKeys', key), { reportId: id, claimedAt: serverTimestamp() });
  if (credit) b.set(doc(db, 'users', uid, 'scanCredits', 'state'), credits({ lastLabelKey: key, ...credit }));
  return b.commit();
}

async function seed(path, value) {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), path), value);
  });
}

test('fiyat: etiket + sahiplik + indeks + hak tek yazımda geçer, herkes okur', async () => {
  await assertSucceeds(priceBatch(alice(), 'alice', 'rep_00001', { credit: { earned: 1, dayIndex: TODAY(), dayLabels: 1 } }));
  await assertSucceeds(getDoc(doc(bob(), 'prices/rep_00001')));
  await assertSucceeds(getDoc(doc(bob(), 'priceIndex/bim__sut-1-l')));
  await assertSucceeds(getDocs(collection(bob(), 'prices')));
  await assertFails(getDoc(doc(anon(), 'prices/rep_00001')));
  // Sahiplik ve haklar yalnızca kişinin kendisine açık.
  await assertSucceeds(getDoc(doc(alice(), 'users/alice/scanCredits/state')));
  await assertFails(getDoc(doc(bob(), 'users/alice/priceClaims/rep_00001')));
  await assertFails(getDoc(doc(bob(), 'users/alice/scanCredits/state')));
});

test('fiyat: sahiplik kaydı olmadan, kimlik ya da fazla alanla yazılamaz', async () => {
  await assertFails(priceBatch(alice(), 'alice', 'rep_00002', { claim: false, index: null, labelKey: false }));
  await assertFails(priceBatch(alice(), 'alice', 'rep_00003', { report: { uid: 'alice' }, index: null, labelKey: false }));
  await assertFails(priceBatch(alice(), 'alice', 'rep_00004', { report: { price: 0 }, index: null, labelKey: false }));
  await assertFails(priceBatch(alice(), 'alice', 'rep_00005', { report: { productKey: 'Süt 1L' }, index: null, labelKey: false }));
  await assertFails(priceBatch(alice(), 'alice', 'rep_00006', { report: { source: 'manual' }, index: null, labelKey: false }));
  await assertFails(priceBatch(alice(), 'alice', 'rep_00007', { report: { observedAt: Date.now() - 90 * DAY }, index: null, labelKey: false }));
  await assertFails(priceBatch(alice(), 'alice', 'rep_00008', { report: { createdAt: Timestamp.now() }, index: null, labelKey: false }));
  // Başkasının adına sahiplik yazılamaz.
  await assertFails(priceBatch(alice(), 'bob', 'rep_00009', { index: null, labelKey: false }));
  // Arama anahtarı zorunlu, en çok 40.
  await assertFails(priceBatch(alice(), 'alice', 'rep_00030', { report: { tokens: [] }, index: null, labelKey: false }));
  await assertFails(priceBatch(alice(), 'alice', 'rep_00031', { report: { tokens: 'sut' }, index: null, labelKey: false }));
  await assertFails(priceBatch(alice(), 'alice', 'rep_00032', { report: { tokens: Array.from({ length: 41 }, (_, i) => `t${i}`) }, index: null, labelKey: false }));
  // Sesle girilen fiyat da paylaşılabilir ama hak kazandırmaz.
  await assertSucceeds(priceBatch(alice(), 'alice', 'rep_00033', { report: { source: 'voice' }, index: null, labelKey: false }));
  await assertFails(priceBatch(alice(), 'alice', 'rep_00034', { report: { source: 'voice', productKey: 'ekmek' }, credit: { earned: 1, dayIndex: TODAY(), dayLabels: 1 } }));
  // Fiş kalemi: etiket anahtarı ve hak olmadan geçer.
  await assertSucceeds(priceBatch(alice(), 'alice', 'rep_00010', { report: { source: 'receipt' }, labelKey: false }));
});

test('fiyat: rapor değiştirilemez, yalnızca sahibi siler', async () => {
  await assertSucceeds(priceBatch(alice(), 'alice', 'rep_00011', { index: null, labelKey: false }));
  await assertFails(updateDoc(doc(alice(), 'prices/rep_00011'), { price: 1 }));
  await assertFails(deleteDoc(doc(bob(), 'prices/rep_00011')));
  await assertSucceeds(deleteDoc(doc(alice(), 'prices/rep_00011')));
});

test('fiyat indeksi: yeni fiyat eskinin yarısı ile iki katı arasında olmalı', async () => {
  await seed('priceIndex/bim__sut-1-l', {
    key: 'bim__sut-1-l', chain: 'bim', productKey: 'sut-1-l', productName: 'Süt 1 L', storeName: null,
    price: 30, currency: 'TRY', lastReportId: 'old', observedAt: Date.now() - DAY, lastAt: daysAgo(1), count: 3,
  });
  await assertFails(priceBatch(alice(), 'alice', 'rep_00012', { report: { price: 90 }, index: 'update', count: 4, labelKey: false }));
  await assertFails(priceBatch(alice(), 'alice', 'rep_00013', { report: { price: 10 }, index: 'update', count: 4, labelKey: false }));
  await assertFails(priceBatch(alice(), 'alice', 'rep_00014', { report: { price: 33 }, index: 'update', count: 9, labelKey: false }));
  await assertSucceeds(priceBatch(alice(), 'alice', 'rep_00015', { report: { price: 33 }, index: 'update', count: 4, labelKey: false }));
  // Aralık dışı fiyat yine de rapor olarak kaydedilir, indeks değişmez.
  await assertSucceeds(priceBatch(alice(), 'alice', 'rep_00016', { report: { price: 90 }, index: null, labelKey: false }));
});

test('fiyat indeksi: eski fiyat 30 günden eskiyse aralık aranmaz', async () => {
  await seed('priceIndex/bim__sut-1-l', {
    key: 'bim__sut-1-l', chain: 'bim', productKey: 'sut-1-l', productName: 'Süt 1 L', storeName: null,
    price: 30, currency: 'TRY', lastReportId: 'old', observedAt: Date.now() - 40 * DAY, lastAt: daysAgo(40), count: 1,
  });
  await assertSucceeds(priceBatch(alice(), 'alice', 'rep_00017', { report: { price: 90 }, index: 'update', count: 2, labelKey: false }));
});

test('etiket hakkı: kabul edilen etiket 1 hak kazandırır, raporsuz hak yazılamaz', async () => {
  // Rapor ve etiket anahtarı olmadan hak artırılamaz.
  await assertFails(setDoc(doc(alice(), 'users/alice/scanCredits/state'),
    credits({ earned: 1, dayIndex: TODAY(), dayLabels: 1, lastLabelKey: 'bim__sut-1-l' })));
  // İki hak birden yazılamaz.
  await assertFails(priceBatch(alice(), 'alice', 'rep_00018', { credit: { earned: 2, dayIndex: TODAY(), dayLabels: 1 } }));
  // Fiyat indeksi yazılmadan (aralık dışı fiyat) hak kazanılmaz.
  await assertFails(priceBatch(alice(), 'alice', 'rep_00019', { index: null, credit: { earned: 1, dayIndex: TODAY(), dayLabels: 1 } }));
  // Fişten gelen kalem hak kazandırmaz.
  await assertFails(priceBatch(alice(), 'alice', 'rep_00020', { report: { source: 'receipt' }, credit: { earned: 1, dayIndex: TODAY(), dayLabels: 1 } }));
  await assertSucceeds(priceBatch(alice(), 'alice', 'rep_00021', { credit: { earned: 1, dayIndex: TODAY(), dayLabels: 1 } }));
});

test('etiket hakkı: aynı markette aynı ürün 7 gün içinde yeniden hak kazandırmaz', async () => {
  await seed('users/alice/labelKeys/bim__sut-1-l', { reportId: 'old', claimedAt: daysAgo(3) });
  await assertFails(priceBatch(alice(), 'alice', 'rep_00022', { credit: { earned: 1, dayIndex: TODAY(), dayLabels: 1 } }));
  // Hak olmadan fiyat yine eklenebilir.
  await assertSucceeds(priceBatch(alice(), 'alice', 'rep_00023', { labelKey: false }));
  // Başka markette aynı ürün hak kazandırır.
  await assertSucceeds(priceBatch(alice(), 'alice', 'rep_00024', { report: { chain: 'a101' }, credit: { earned: 1, dayIndex: TODAY(), dayLabels: 1 } }));
});

test('etiket hakkı: 7 gün geçince aynı ürün yeniden hak kazandırır', async () => {
  await seed('users/alice/labelKeys/bim__sut-1-l', { reportId: 'old', claimedAt: daysAgo(8) });
  await assertSucceeds(priceBatch(alice(), 'alice', 'rep_00025', { credit: { earned: 1, dayIndex: TODAY(), dayLabels: 1 } }));
});

test('etiket hakkı: günde en çok 10 etiketten hak, ertesi gün sayaç sıfırlanır', async () => {
  const state = { earned: 15, spent: 2, dayIndex: TODAY(), dayLabels: 10, monthKey: 202612, monthUsed: 3, lastLabelKey: 'x__y', updatedAt: new Date(), updatedBy: 'android' };
  await seed('users/alice/scanCredits/state', state);
  await assertFails(priceBatch(alice(), 'alice', 'rep_00026', { credit: { earned: 16, spent: 2, dayIndex: TODAY(), dayLabels: 11, monthKey: 202612, monthUsed: 3 } }));
  await assertFails(priceBatch(alice(), 'alice', 'rep_00027', { credit: { earned: 16, spent: 2, dayIndex: TODAY(), dayLabels: 10, monthKey: 202612, monthUsed: 3 } }));
  await seed('users/alice/scanCredits/state', { ...state, dayIndex: TODAY() - 1 });
  await assertSucceeds(priceBatch(alice(), 'alice', 'rep_00028', { credit: { earned: 16, spent: 2, dayIndex: TODAY(), dayLabels: 1, monthKey: 202612, monthUsed: 3 } }));
});

test('tarama hakkı: aylık ücretsiz ya da kazanılmış haktan birer birer harcanır', async () => {
  const ref = doc(alice(), 'users/alice/scanCredits/state');
  await assertSucceeds(setDoc(ref, credits({ monthKey: 202612, monthUsed: 1 })));
  await assertSucceeds(setDoc(ref, credits({ monthKey: 202612, monthUsed: 2 })));
  await assertFails(setDoc(ref, credits({ monthKey: 202612, monthUsed: 4 })));
  await assertFails(setDoc(ref, credits({ monthKey: 202612, monthUsed: 0 })));
  await assertSucceeds(setDoc(ref, credits({ monthKey: 202701, monthUsed: 1 })));
  await assertFails(setDoc(ref, credits({ monthKey: 202612, monthUsed: 1 })));
  // Kazanılmamış hak harcanamaz, kazanılmış hak birer birer harcanır.
  await assertFails(setDoc(ref, credits({ spent: 1, monthKey: 202701, monthUsed: 1 })));
  await seed('users/alice/scanCredits/state', { ...credits({ earned: 2, monthKey: 202701, monthUsed: 1 }), updatedAt: new Date() });
  await assertSucceeds(setDoc(ref, credits({ earned: 2, spent: 1, monthKey: 202701, monthUsed: 1 })));
  await assertFails(setDoc(ref, credits({ earned: 2, spent: 3, monthKey: 202701, monthUsed: 1 })));
  await assertFails(setDoc(doc(alice(), 'users/alice/scanCredits/other'), credits({ monthKey: 202701, monthUsed: 1 })));
});

test('ayarlar: fiyat paylaşımı izni ve şehir', async () => {
  const ref = doc(alice(), 'users/alice/settings/preferences');
  await assertSucceeds(setDoc(ref, { sharePrices: true, ...meta() }, { merge: true }));
  await assertFails(setDoc(ref, { sharePrices: 'yes', ...meta() }, { merge: true }));
  await assertSucceeds(setDoc(ref, { city: 'İstanbul', ...meta() }, { merge: true }));
  await assertSucceeds(setDoc(ref, { city: null, ...meta() }, { merge: true }));
  await assertFails(setDoc(ref, { city: 'x'.repeat(41), ...meta() }, { merge: true }));
});

test('hesap silme: fiyat sahipliği, etiket anahtarları ve haklar silinir', async () => {
  await assertSucceeds(priceBatch(alice(), 'alice', 'rep_00029', { credit: { earned: 1, dayIndex: TODAY(), dayLabels: 1 } }));
  const db = alice();
  await assertFails(deleteDoc(doc(db, 'users/alice/priceClaims/rep_00029')));
  await assertFails(deleteDoc(doc(db, 'users/alice/scanCredits/state')));
  await assertSucceeds(setDoc(doc(db, 'users/alice'), { uid: 'alice', email: 'a@example.com' }));
  await assertSucceeds(setDoc(doc(db, 'users/alice'), { deletingAt: serverTimestamp() }, { merge: true }));
  await assertSucceeds(deleteDoc(doc(db, 'prices/rep_00029')));
  await assertSucceeds(deleteDoc(doc(db, 'users/alice/priceClaims/rep_00029')));
  await assertSucceeds(deleteDoc(doc(db, 'users/alice/labelKeys/bim__sut-1-l')));
  await assertSucceeds(deleteDoc(doc(db, 'users/alice/scanCredits/state')));
});
