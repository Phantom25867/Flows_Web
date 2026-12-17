// Firestore güvenlik kuralları testleri. Çalıştırma: npm test (emülatörü kendisi açar).
import { test, before, after, beforeEach } from 'node:test';
import { readFileSync } from 'node:fs';
import {
  initializeTestEnvironment,
  assertSucceeds,
  assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc, setDoc, getDoc, getDocs, deleteDoc, updateDoc, serverTimestamp, writeBatch, deleteField,
  collection, query, where, arrayUnion, arrayRemove,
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
