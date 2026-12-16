import { Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useApp } from '../AppContext'
import { t } from '../i18n'
import type { CategoryView } from '../lib/categories'
import { iconFor } from '../lib/icons'
import { type TxType, newId } from '../lib/model'
import { saveCategory, saveSubCategory } from '../lib/repo'

const COLORS = ['#10B981', '#38BDF8', '#F59E0B', '#EF4444', '#A17CB7', '#D97A66', '#5A9A9A', '#C27B8B', '#71869B', '#9B8B62']

/** CSS #RRGGBB → Android'in beklediği #AARRGGBB (tam opak). */
const toArgb = (hex: string) => `#FF${hex.slice(1).toUpperCase()}`

export function Categories() {
  const { uid, categories } = useApp()
  const [type, setType] = useState<TxType>('EXPENSE')
  const list = categories.filter((c) => c.type === type)

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-3">
        <div className="grid grid-cols-2 bg-gf-surface p-1 rounded-xl border border-gf-divider">
          {(['EXPENSE', 'INCOME'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setType(k)}
              className={`px-4 py-1.5 text-sm font-semibold rounded-lg ${type === k ? 'bg-gf-card-active text-white' : 'text-gf-secondary hover:text-white'}`}
            >
              {k === 'EXPENSE' ? t('gider') : t('gelir')}
            </button>
          ))}
        </div>
        <p className="text-xs text-gf-secondary">{t('web_categories_sync_hint')}</p>
      </div>

      <NewCategoryForm
        type={type}
        onCreate={(name, color) =>
          saveCategory(uid, {
            id: newId(`custom_${type.toLowerCase()}_`),
            type,
            name,
            iconName: 'category',
            colorHex: toArgb(color),
            sortOrder: Math.max(0, ...categories.filter((c) => c.type === type).map((c) => c.sortOrder)) + 1,
          })
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {list.map((c) => (
          <CategoryCard key={c.id} category={c} uid={uid} />
        ))}
      </div>
    </div>
  )
}

function NewCategoryForm({ type, onCreate }: { type: TxType; onCreate: (name: string, color: string) => void }) {
  const [name, setName] = useState('')
  const [color, setColor] = useState(COLORS[0])
  function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    onCreate(name.trim(), color)
    setName('')
  }
  return (
    <form onSubmit={submit} className="card p-4 flex flex-wrap items-center gap-3">
      <input
        className="input flex-1 min-w-48"
        maxLength={60}
        placeholder={type === 'EXPENSE' ? t('web_new_expense_category') : t('web_new_income_category')}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <div className="flex gap-1.5">
        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={t('web_color', c)}
            onClick={() => setColor(c)}
            className={`w-6 h-6 rounded-full border-2 ${color === c ? 'border-white' : 'border-transparent'}`}
            style={{ background: c }}
          />
        ))}
      </div>
      <button type="submit" className="btn-primary flex items-center gap-1.5" disabled={!name.trim()}>
        <Plus size={16} /> {t('ekle')}
      </button>
    </form>
  )
}

function CategoryCard({ category, uid }: { category: CategoryView; uid: string }) {
  const Icon = iconFor(category.icon)
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')

  function addSub(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    void saveSubCategory(uid, {
      id: newId('custom_sub_'),
      parentCategoryId: category.id,
      name: name.trim(),
      iconName: 'category',
      sortOrder: category.subcategories.length,
    })
    setName('')
    setAdding(false)
  }

  return (
    <section className="card p-4">
      <div className="flex items-center gap-2 mb-3">
        <span className="w-8 h-8 rounded-full grid place-items-center" style={{ background: `${category.color.slice(0, 7)}26`, color: category.color }}>
          <Icon size={16} />
        </span>
        <h3 className="font-bold flex-1">{category.name}</h3>
        {category.isCustom && <span className="text-[10px] font-semibold text-gf-blue bg-gf-blue/10 px-2 py-0.5 rounded-md">{t('web_custom')}</span>}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {category.subcategories.map((s) => {
          const SubIcon = iconFor(s.icon)
          return (
            <span
              key={s.id}
              className={`flex items-center gap-1 text-xs px-2 py-1 rounded-full border ${s.isCustom ? 'border-gf-blue/40 text-gf-blue' : 'border-gf-divider text-gf-secondary'}`}
            >
              <SubIcon size={12} style={{ color: category.color }} />
              {s.name}
            </span>
          )
        })}
        {adding ? (
          <form onSubmit={addSub} className="flex gap-1.5">
            <input autoFocus className="input py-1 text-xs w-40" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder={t('alt_kategori_adi')} />
            <button type="submit" className="btn-primary py-1 px-2 text-xs">{t('ekle')}</button>
          </form>
        ) : (
          <button type="button" onClick={() => setAdding(true)} className="text-xs px-2 py-1 rounded-lg border border-dashed border-gf-divider text-gf-secondary hover:text-white">
            + {t('web_subcategory')}
          </button>
        )}
      </div>
    </section>
  )
}
