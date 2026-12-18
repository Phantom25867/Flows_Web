import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { useApp } from '../AppContext'
import { t } from '../i18n'
import type { CategoryView } from '../lib/categories'
import { ICON_NAMES, iconFor } from '../lib/icons'
import { Modal } from '../components/Modal'
import { type CustomCategory, type CustomSubCategory, type TxType, newId } from '../lib/model'
import { deleteCustomCategory, deleteCustomSubCategory, saveCategory, saveSubCategory } from '../lib/repo'

const COLORS = ['#10B981', '#38BDF8', '#F59E0B', '#EF4444', '#A17CB7', '#D97A66', '#5A9A9A', '#C27B8B', '#71869B', '#9B8B62']

/** CSS #RRGGBB → Android'in beklediği #AARRGGBB (tam opak). */
const toArgb = (hex: string) => `#FF${hex.slice(1).toUpperCase()}`
/** #AARRGGBB ya da #RRGGBB → seçicide kullanılan #RRGGBB. */
const toCss = (hex: string) => `#${hex.slice(-6)}`.toUpperCase()

type Editing = { kind: 'category'; item: CustomCategory } | { kind: 'sub'; item: CustomSubCategory } | null

export function Categories() {
  const { uid, categories, customCategories, customSubs, transactions } = useApp()
  const [type, setType] = useState<TxType>('EXPENSE')
  const [editing, setEditing] = useState<Editing>(null)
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
          <CategoryCard
            key={c.id}
            category={c}
            uid={uid}
            onEdit={() => {
              const item = customCategories.find((x) => x.id === c.id)
              if (item) setEditing({ kind: 'category', item })
            }}
            onEditSub={(subId) => {
              const item = customSubs.find((x) => x.id === subId)
              if (item) setEditing({ kind: 'sub', item })
            }}
          />
        ))}
      </div>

      {editing?.kind === 'category' && (
        <CategoryEditor
          item={editing.item}
          onClose={() => setEditing(null)}
          onSave={(next) => void saveCategory(uid, next)}
          onDelete={() => {
            const subIds = customSubs.filter((x) => x.parentCategoryId === editing.item.id).map((x) => x.id)
            void deleteCustomCategory(uid, editing.item, subIds, transactions)
          }}
        />
      )}
      {editing?.kind === 'sub' && (
        <SubCategoryEditor
          item={editing.item}
          onClose={() => setEditing(null)}
          onSave={(next) => void saveSubCategory(uid, next)}
          onDelete={() => void deleteCustomSubCategory(uid, editing.item.id, transactions)}
        />
      )}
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

function CategoryCard({ category, uid, onEdit, onEditSub }: { category: CategoryView; uid: string; onEdit: () => void; onEditSub: (id: string) => void }) {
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
        {category.isCustom && (
          <button type="button" onClick={onEdit} aria-label={t('web_edit_category')} title={t('web_edit_category')} className="p-1.5 rounded-lg text-gf-secondary hover:text-white hover:bg-gf-card-active">
            <Pencil size={14} />
          </button>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {category.subcategories.map((s) => {
          const SubIcon = iconFor(s.icon)
          const cls = `flex items-center gap-1 text-xs px-2 py-1 rounded-full border ${s.isCustom ? 'border-gf-blue/40 text-gf-blue hover:bg-gf-blue/10' : 'border-gf-divider text-gf-secondary'}`
          const body = (
            <>
              <SubIcon size={12} style={{ color: category.color }} />
              {s.name}
            </>
          )
          return s.isCustom ? (
            <button key={s.id} type="button" className={cls} onClick={() => onEditSub(s.id)} title={t('web_edit_subcategory')}>
              {body}
            </button>
          ) : (
            <span key={s.id} className={cls}>
              {body}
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

/** Simge seçici: Android ile aynı simge adları, aramayla süzülür. */
function IconPicker({ value, onChange, color }: { value: string; onChange: (name: string) => void; color: string }) {
  const [query, setQuery] = useState('')
  const names = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/\s+/g, '_')
    return q ? ICON_NAMES.filter((n) => n.includes(q)) : ICON_NAMES
  }, [query])
  return (
    <div>
      <span className="label">{t('web_icon')}</span>
      <input className="input mb-2" placeholder={t('simge_ara')} value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="grid grid-cols-8 gap-1.5 max-h-40 overflow-y-auto p-1">
        {names.map((n) => {
          const Icon = iconFor(n)
          const selected = n === value
          return (
            <button
              key={n}
              type="button"
              aria-label={n}
              aria-pressed={selected}
              onClick={() => onChange(n)}
              className={`aspect-square rounded-lg grid place-items-center border ${selected ? 'border-white' : 'border-transparent hover:bg-gf-card-active'}`}
              style={selected ? { background: `${color}33`, color } : undefined}
            >
              <Icon size={16} />
            </button>
          )
        })}
      </div>
    </div>
  )
}

function DeleteButton({ onDelete }: { onDelete: () => void }) {
  const [confirm, setConfirm] = useState(false)
  return confirm ? (
    <button type="button" onClick={onDelete} className="btn-ghost text-gf-red border-gf-red/40">{t('web_confirm_delete')}</button>
  ) : (
    <button type="button" onClick={() => setConfirm(true)} className="btn-ghost text-gf-red flex items-center gap-1.5"><Trash2 size={16} /> {t('sil')}</button>
  )
}

function EditorFooter({ onClose, onDelete }: { onClose: () => void; onDelete: () => void }) {
  return (
    <>
      <DeleteButton onDelete={onDelete} />
      <div className="flex-1" />
      <button type="button" onClick={onClose} className="btn-ghost">{t('vazgec')}</button>
      <button type="submit" className="btn-primary">{t('kaydet')}</button>
    </>
  )
}

function CategoryEditor({ item, onClose, onSave, onDelete }: { item: CustomCategory; onClose: () => void; onSave: (c: CustomCategory) => void; onDelete: () => void }) {
  const [name, setName] = useState(item.name)
  const [icon, setIcon] = useState(item.iconName)
  const [color, setColor] = useState(toCss(item.colorHex))
  function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    onSave({ ...item, name: name.trim(), iconName: icon, colorHex: toArgb(color) })
    onClose()
  }
  return (
    <Modal title={t('web_edit_category')} onClose={onClose} onSubmit={submit} footer={<EditorFooter onClose={onClose} onDelete={() => { onDelete(); onClose() }} />}>
      <div>
        <label className="label" htmlFor="cat-name">{t('kategori_adi')}</label>
        <input id="cat-name" className="input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="flex flex-wrap gap-1.5">
        {COLORS.map((c) => (
          <button
            key={c}
            type="button"
            aria-label={t('web_color', c)}
            aria-pressed={color === c}
            onClick={() => setColor(c)}
            className={`w-7 h-7 rounded-full border-2 ${color === c ? 'border-white' : 'border-transparent'}`}
            style={{ background: c }}
          />
        ))}
      </div>
      <IconPicker value={icon} onChange={setIcon} color={color} />
      <p className="text-xs text-gf-secondary">{t('ozel_kategori_silme_notu')}</p>
    </Modal>
  )
}

function SubCategoryEditor({ item, onClose, onSave, onDelete }: { item: CustomSubCategory; onClose: () => void; onSave: (s: CustomSubCategory) => void; onDelete: () => void }) {
  const [name, setName] = useState(item.name)
  const [icon, setIcon] = useState(item.iconName)
  function submit(e: FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    onSave({ ...item, name: name.trim(), iconName: icon })
    onClose()
  }
  return (
    <Modal title={t('web_edit_subcategory')} onClose={onClose} onSubmit={submit} footer={<EditorFooter onClose={onClose} onDelete={() => { onDelete(); onClose() }} />}>
      <div>
        <label className="label" htmlFor="sub-name">{t('alt_kategori_adi')}</label>
        <input id="sub-name" className="input" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <IconPicker value={icon} onChange={setIcon} color="#38BDF8" />
      <p className="text-xs text-gf-secondary">{t('ozel_alt_kategori_silme_notu')}</p>
    </Modal>
  )
}
