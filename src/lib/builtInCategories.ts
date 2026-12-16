// Uygulamadaki yerleşik kategoriler (Android: DefaultCategoriesSeeder + values-tr/strings_app.xml).
// Android kaynaklarından üretildi; yerleşik kategori değişirse ikisi birlikte güncellenmeli.
// Ekranda gösterilen ad çeviri dosyasından (anahtar = kimlik) gelir; buradaki Türkçe `name`
// yalnızca eski web kayıtlarındaki kategori adını kimliğe çevirmek için tutulur.
import type { TxType } from './model'

export interface BuiltInCategory {
  id: string
  type: TxType
  name: string
  icon: string
  color: string
  sortOrder: number
  subcategories: { id: string; name: string; icon: string }[]
}

export const BUILT_IN_CATEGORIES: BuiltInCategory[] = [
  { id: "exp_dining", type: 'EXPENSE', name: "Beslenme", icon: 'restaurant', color: '#D97A66', sortOrder: 0, subcategories: [
    { id: "exp_dining_groceries", name: "Market & Süpermarket", icon: 'shopping_cart' },
    { id: "exp_dining_restaurants", name: "Restoran & Dışarıda Yemek", icon: 'restaurant' },
    { id: "exp_dining_cafes", name: "Kafe & Kahve", icon: 'coffee' },
    { id: "exp_dining_online_food", name: "Online Yemek Siparişi", icon: 'delivery_dining' },
    { id: "exp_dining_nightlife", name: "Bar & Gece Hayatı", icon: 'nightlife' },
  ] },
  { id: "exp_housing", type: 'EXPENSE', name: "Konut", icon: 'home', color: '#9B87C5', sortOrder: 1, subcategories: [
    { id: "exp_housing_rent_mortgage", name: "Kira & Konut Kredisi", icon: 'home' },
    { id: "exp_housing_dues", name: "Aidat & Site Yönetimi", icon: 'apartment' },
    { id: "exp_housing_electricity", name: "Elektrik", icon: 'bolt' },
    { id: "exp_housing_gas_heating", name: "Doğalgaz & Isınma", icon: 'local_fire_department' },
    { id: "exp_housing_water_waste", name: "Su & Atık Yönetimi", icon: 'water_drop' },
    { id: "exp_housing_internet_tv", name: "İnternet & TV", icon: 'wifi' },
    { id: "exp_housing_mobile_phone", name: "Cep Telefonu", icon: 'smartphone' },
    { id: "exp_housing_renovation_furniture", name: "Ev Tadilatı & Mobilya", icon: 'chair' },
  ] },
  { id: "exp_transport", type: 'EXPENSE', name: "Ulaşım", icon: 'directions_car', color: '#D99A48', sortOrder: 2, subcategories: [
    { id: "exp_transport_fuel_ev_charging", name: "Yakıt & Elektrikli Şarj", icon: 'local_gas_station' },
    { id: "exp_transport_public_transit", name: "Toplu Taşıma", icon: 'directions_bus' },
    { id: "exp_transport_taxi_rideshare", name: "Taksi & Paylaşımlı Yolculuk", icon: 'local_taxi' },
    { id: "exp_transport_parking_tolls", name: "Otopark & Geçiş Ücretleri", icon: 'local_parking' },
    { id: "exp_transport_maintenance_repair", name: "Araç Bakım & Onarım", icon: 'build' },
    { id: "exp_transport_insurance_registration", name: "Araç Sigortası & Ruhsat", icon: 'verified_user' },
    { id: "exp_transport_loan_leasing", name: "Araç Kredisi & Kiralama", icon: 'car_rental' },
  ] },
  { id: "exp_shopping", type: 'EXPENSE', name: "Alışveriş", icon: 'shopping_bag', color: '#C77F54', sortOrder: 3, subcategories: [
    { id: "exp_shopping_apparel_footwear", name: "Giyim & Ayakkabı", icon: 'checkroom' },
    { id: "exp_shopping_electronics_software", name: "Elektronik & Yazılım", icon: 'devices' },
    { id: "exp_shopping_cosmetics_personal_care", name: "Kozmetik & Kişisel Bakım", icon: 'face' },
    { id: "exp_shopping_hair_salon", name: "Kuaför & Güzellik Salonu", icon: 'content_cut' },
  ] },
  { id: "exp_subscriptions", type: 'EXPENSE', name: "Abonelikler", icon: 'subscriptions', color: '#8674B8', sortOrder: 4, subcategories: [
    { id: "exp_subscriptions_streaming_media", name: "Yayın & Medya Platformları", icon: 'live_tv' },
    { id: "exp_subscriptions_cloud_productivity", name: "Bulut & Üretkenlik", icon: 'cloud' },
    { id: "exp_subscriptions_memberships", name: "Üyelikler", icon: 'card_membership' },
  ] },
  { id: "exp_health", type: 'EXPENSE', name: "Sağlık", icon: 'health_and_safety', color: '#C86F72', sortOrder: 5, subcategories: [
    { id: "exp_health_pharmacy_medicine", name: "Eczane & İlaç", icon: 'medication' },
    { id: "exp_health_doctor_dentist", name: "Doktor & Diş Hekimi", icon: 'medical_services' },
    { id: "exp_health_sports_fitness", name: "Spor & Fitness", icon: 'fitness_center' },
    { id: "exp_health_eyewear_medical_devices", name: "Gözlük & Medikal Cihazlar", icon: 'visibility' },
  ] },
  { id: "exp_lifestyle", type: 'EXPENSE', name: "Yaşam", icon: 'celebration', color: '#A17CB7', sortOrder: 6, subcategories: [
    { id: "exp_lifestyle_flights_lodging", name: "Uçuş & Konaklama", icon: 'flight' },
    { id: "exp_lifestyle_cinema_concert_events", name: "Sinema, Konser & Etkinlik", icon: 'confirmation_number' },
    { id: "exp_lifestyle_hobbies_games", name: "Hobi & Oyun", icon: 'sports_esports' },
    { id: "exp_lifestyle_books_publications", name: "Kitap & Yayınlar", icon: 'menu_book' },
  ] },
  { id: "exp_finance", type: 'EXPENSE', name: "Finans", icon: 'account_balance', color: '#71869B', sortOrder: 7, subcategories: [
    { id: "exp_finance_taxes_fees", name: "Vergiler & Resmi Harçlar", icon: 'request_quote' },
    { id: "exp_finance_debt_loan_payments", name: "Borç & Kredi Ödemeleri", icon: 'payments' },
    { id: "exp_finance_bank_fees_interest", name: "Banka Masrafları & Faiz", icon: 'account_balance_wallet' },
    { id: "exp_finance_insurance", name: "Sigorta (Sağlık, Hayat, Konut)", icon: 'security' },
    { id: "exp_finance_investments_savings", name: "Yatırım & Birikim", icon: 'savings' },
  ] },
  { id: "exp_family", type: 'EXPENSE', name: "Aile", icon: 'family_restroom', color: '#C27B8B', sortOrder: 8, subcategories: [
    { id: "exp_family_education_courses", name: "Eğitim & Kurslar", icon: 'school' },
    { id: "exp_family_child_care", name: "Çocuk & Bakım", icon: 'child_care' },
    { id: "exp_family_pets_vet", name: "Evcil Hayvan & Veteriner", icon: 'pets' },
    { id: "exp_family_gifts_donations", name: "Hediye & Bağış", icon: 'card_giftcard' },
  ] },
  { id: "inc_salary", type: 'INCOME', name: "Maaş", icon: 'account_balance_wallet', color: '#4F9C78', sortOrder: 9, subcategories: [
    { id: "inc_salary_primary_salary", name: "Ana Maaş", icon: 'payments' },
    { id: "inc_salary_bonus_commission", name: "İkramiye & Prim", icon: 'redeem' },
    { id: "inc_salary_overtime", name: "Fazla Mesai", icon: 'schedule' },
  ] },
  { id: "inc_business", type: 'INCOME', name: "İş", icon: 'work', color: '#5A9A9A', sortOrder: 10, subcategories: [
    { id: "inc_business_freelance", name: "Serbest Çalışma", icon: 'laptop' },
    { id: "inc_business_sales_trade", name: "Satış & Ticaret", icon: 'storefront' },
    { id: "inc_business_customer_collections", name: "Müşteri Tahsilatı", icon: 'receipt_long' },
  ] },
  { id: "inc_investments", type: 'INCOME', name: "Yatırım", icon: 'trending_up', color: '#719B68', sortOrder: 11, subcategories: [
    { id: "inc_investments_dividends", name: "Temettü", icon: 'paid' },
    { id: "inc_investments_interest_returns", name: "Faiz & Getiri", icon: 'percent' },
    { id: "inc_investments_trading_profit", name: "Alım Satım Karı", icon: 'candlestick_chart' },
  ] },
  { id: "inc_rental", type: 'INCOME', name: "Kira", icon: 'key', color: '#9B8B62', sortOrder: 12, subcategories: [
    { id: "inc_rental_residential", name: "Konut Kirası", icon: 'home' },
    { id: "inc_rental_commercial_other", name: "Ticari & Diğer Kira", icon: 'business' },
  ] },
  { id: "inc_digital", type: 'INCOME', name: "Dijital", icon: 'devices', color: '#6386A1', sortOrder: 13, subcategories: [
    { id: "inc_digital_apps_software", name: "Uygulama & Yazılım", icon: 'apps' },
    { id: "inc_digital_content_royalties", name: "İçerik & Telif", icon: 'copyright' },
    { id: "inc_digital_products", name: "Dijital Ürünler", icon: 'shopping_bag' },
  ] },
  { id: "inc_benefits", type: 'INCOME', name: "Sosyal", icon: 'volunteer_activism', color: '#9A718F', sortOrder: 14, subcategories: [
    { id: "inc_benefits_government_support", name: "Devlet Desteği", icon: 'account_balance' },
    { id: "inc_benefits_pension_insurance", name: "Emeklilik & Sigorta", icon: 'health_and_safety' },
    { id: "inc_benefits_scholarships_education", name: "Burs & Eğitim", icon: 'school' },
  ] },
  { id: "exp_general", type: 'EXPENSE', name: "Diğer", icon: 'add', color: '#10B981', sortOrder: 15, subcategories: [
    { id: "exp_general_uncategorized", name: "Sınıflandırılmamış Harcamalar", icon: 'more_horiz' },
  ] },
  { id: "inc_other", type: 'INCOME', name: "Diğer", icon: 'more_horiz', color: '#84918D', sortOrder: 16, subcategories: [
    { id: "inc_other_gifts_allowance", name: "Hediye & Harçlık", icon: 'card_giftcard' },
    { id: "inc_other_refunds_reimbursements", name: "İade & Geri Ödeme", icon: 'currency_exchange' },
    { id: "inc_other_miscellaneous", name: "Çeşitli Gelirler", icon: 'attach_money' },
  ] },
]
