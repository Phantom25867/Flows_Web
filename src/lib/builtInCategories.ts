// Uygulamadaki yerleşik kategoriler (Android: DefaultCategoriesSeeder + values-tr/strings_app.xml).
// Android kaynaklarından üretildi; yerleşik kategori değişirse ikisi birlikte güncellenmeli.
import type { TxType } from './model'

export interface BuiltInCategory {
  id: string
  type: TxType
  name: string
  color: string
  sortOrder: number
  subcategories: { id: string; name: string }[]
}

export const BUILT_IN_CATEGORIES: BuiltInCategory[] = [
  { id: "exp_dining", type: 'EXPENSE', name: "Beslenme", color: '#D97A66', sortOrder: 0, subcategories: [
    { id: "exp_dining_groceries", name: "Market & Süpermarket" },
    { id: "exp_dining_restaurants", name: "Restoran & Dışarıda Yemek" },
    { id: "exp_dining_cafes", name: "Kafe & Kahve" },
    { id: "exp_dining_online_food", name: "Online Yemek Siparişi" },
    { id: "exp_dining_nightlife", name: "Bar & Gece Hayatı" },
  ] },
  { id: "exp_housing", type: 'EXPENSE', name: "Konut", color: '#9B87C5', sortOrder: 1, subcategories: [
    { id: "exp_housing_rent_mortgage", name: "Kira & Konut Kredisi" },
    { id: "exp_housing_dues", name: "Aidat & Site Yönetimi" },
    { id: "exp_housing_electricity", name: "Elektrik" },
    { id: "exp_housing_gas_heating", name: "Doğalgaz & Isınma" },
    { id: "exp_housing_water_waste", name: "Su & Atık Yönetimi" },
    { id: "exp_housing_internet_tv", name: "İnternet & TV" },
    { id: "exp_housing_mobile_phone", name: "Cep Telefonu" },
    { id: "exp_housing_renovation_furniture", name: "Ev Tadilatı & Mobilya" },
  ] },
  { id: "exp_transport", type: 'EXPENSE', name: "Ulaşım", color: '#D99A48', sortOrder: 2, subcategories: [
    { id: "exp_transport_fuel_ev_charging", name: "Yakıt & Elektrikli Şarj" },
    { id: "exp_transport_public_transit", name: "Toplu Taşıma" },
    { id: "exp_transport_taxi_rideshare", name: "Taksi & Paylaşımlı Yolculuk" },
    { id: "exp_transport_parking_tolls", name: "Otopark & Geçiş Ücretleri" },
    { id: "exp_transport_maintenance_repair", name: "Araç Bakım & Onarım" },
    { id: "exp_transport_insurance_registration", name: "Araç Sigortası & Ruhsat" },
    { id: "exp_transport_loan_leasing", name: "Araç Kredisi & Kiralama" },
  ] },
  { id: "exp_shopping", type: 'EXPENSE', name: "Alışveriş", color: '#C77F54', sortOrder: 3, subcategories: [
    { id: "exp_shopping_apparel_footwear", name: "Giyim & Ayakkabı" },
    { id: "exp_shopping_electronics_software", name: "Elektronik & Yazılım" },
    { id: "exp_shopping_cosmetics_personal_care", name: "Kozmetik & Kişisel Bakım" },
    { id: "exp_shopping_hair_salon", name: "Kuaför & Güzellik Salonu" },
  ] },
  { id: "exp_subscriptions", type: 'EXPENSE', name: "Abonelikler", color: '#8674B8', sortOrder: 4, subcategories: [
    { id: "exp_subscriptions_streaming_media", name: "Yayın & Medya Platformları" },
    { id: "exp_subscriptions_cloud_productivity", name: "Bulut & Üretkenlik" },
    { id: "exp_subscriptions_memberships", name: "Üyelikler" },
  ] },
  { id: "exp_health", type: 'EXPENSE', name: "Sağlık", color: '#C86F72', sortOrder: 5, subcategories: [
    { id: "exp_health_pharmacy_medicine", name: "Eczane & İlaç" },
    { id: "exp_health_doctor_dentist", name: "Doktor & Diş Hekimi" },
    { id: "exp_health_sports_fitness", name: "Spor & Fitness" },
    { id: "exp_health_eyewear_medical_devices", name: "Gözlük & Medikal Cihazlar" },
  ] },
  { id: "exp_lifestyle", type: 'EXPENSE', name: "Yaşam", color: '#A17CB7', sortOrder: 6, subcategories: [
    { id: "exp_lifestyle_flights_lodging", name: "Uçuş & Konaklama" },
    { id: "exp_lifestyle_cinema_concert_events", name: "Sinema, Konser & Etkinlik" },
    { id: "exp_lifestyle_hobbies_games", name: "Hobi & Oyun" },
    { id: "exp_lifestyle_books_publications", name: "Kitap & Yayınlar" },
  ] },
  { id: "exp_finance", type: 'EXPENSE', name: "Finans", color: '#71869B', sortOrder: 7, subcategories: [
    { id: "exp_finance_taxes_fees", name: "Vergiler & Resmi Harçlar" },
    { id: "exp_finance_debt_loan_payments", name: "Borç & Kredi Ödemeleri" },
    { id: "exp_finance_bank_fees_interest", name: "Banka Masrafları & Faiz" },
    { id: "exp_finance_insurance", name: "Sigorta (Sağlık, Hayat, Konut)" },
    { id: "exp_finance_investments_savings", name: "Yatırım & Birikim" },
  ] },
  { id: "exp_family", type: 'EXPENSE', name: "Aile", color: '#C27B8B', sortOrder: 8, subcategories: [
    { id: "exp_family_education_courses", name: "Eğitim & Kurslar" },
    { id: "exp_family_child_care", name: "Çocuk & Bakım" },
    { id: "exp_family_pets_vet", name: "Evcil Hayvan & Veteriner" },
    { id: "exp_family_gifts_donations", name: "Hediye & Bağış" },
  ] },
  { id: "inc_salary", type: 'INCOME', name: "Maaş", color: '#4F9C78', sortOrder: 9, subcategories: [
    { id: "inc_salary_primary_salary", name: "Ana Maaş" },
    { id: "inc_salary_bonus_commission", name: "İkramiye & Prim" },
    { id: "inc_salary_overtime", name: "Fazla Mesai" },
  ] },
  { id: "inc_business", type: 'INCOME', name: "İş", color: '#5A9A9A', sortOrder: 10, subcategories: [
    { id: "inc_business_freelance", name: "Serbest Çalışma" },
    { id: "inc_business_sales_trade", name: "Satış & Ticaret" },
    { id: "inc_business_customer_collections", name: "Müşteri Tahsilatı" },
  ] },
  { id: "inc_investments", type: 'INCOME', name: "Yatırım", color: '#719B68', sortOrder: 11, subcategories: [
    { id: "inc_investments_dividends", name: "Temettü" },
    { id: "inc_investments_interest_returns", name: "Faiz & Getiri" },
    { id: "inc_investments_trading_profit", name: "Alım Satım Karı" },
  ] },
  { id: "inc_rental", type: 'INCOME', name: "Kira", color: '#9B8B62', sortOrder: 12, subcategories: [
    { id: "inc_rental_residential", name: "Konut Kirası" },
    { id: "inc_rental_commercial_other", name: "Ticari & Diğer Kira" },
  ] },
  { id: "inc_digital", type: 'INCOME', name: "Dijital", color: '#6386A1', sortOrder: 13, subcategories: [
    { id: "inc_digital_apps_software", name: "Uygulama & Yazılım" },
    { id: "inc_digital_content_royalties", name: "İçerik & Telif" },
    { id: "inc_digital_products", name: "Dijital Ürünler" },
  ] },
  { id: "inc_benefits", type: 'INCOME', name: "Sosyal", color: '#9A718F', sortOrder: 14, subcategories: [
    { id: "inc_benefits_government_support", name: "Devlet Desteği" },
    { id: "inc_benefits_pension_insurance", name: "Emeklilik & Sigorta" },
    { id: "inc_benefits_scholarships_education", name: "Burs & Eğitim" },
  ] },
  { id: "exp_general", type: 'EXPENSE', name: "Diğer", color: '#10B981', sortOrder: 15, subcategories: [
    { id: "exp_general_uncategorized", name: "Sınıflandırılmamış Harcamalar" },
  ] },
  { id: "inc_other", type: 'INCOME', name: "Diğer", color: '#84918D', sortOrder: 16, subcategories: [
    { id: "inc_other_gifts_allowance", name: "Hediye & Harçlık" },
    { id: "inc_other_refunds_reimbursements", name: "İade & Geri Ödeme" },
    { id: "inc_other_miscellaneous", name: "Çeşitli Gelirler" },
  ] },
]
