import {
  COC_SKILL_FAMILIES,
  cocOccupationProfile,
  cocSkillDefinitions,
  cocOccupationSkillPool,
  cocOptionalOccupationSlots,
} from '../../shared/coc-career';
import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Check, CircleAlert, RefreshCw, RotateCcw, ShieldCheck } from 'lucide-react';
import type { Character } from '../../shared/types';
import { DND_SKILLS, DND_ATTRIBUTES } from '../../shared/rules';
import {
  dndClassRule,
  dndBackground,
  expertiseOptions,
  cocBudget,
  cocSkillBase,
  changeCocSkillSlot,
  defaultAllocation,
  defaultCocAllocation,
  dndAncestry,
  dndSaves,
  dndSkillModifier,
  expertiseLimit,
  occupationOptions,
  replacementCount,
  resetAllocation,
  skillRange,
  suggestAllocation,
  syncAllocation,
  validateCreation,
  type CreationPolicy,
  type DndAllocation,
} from '../../shared/creation';
import { getDndEdition } from '../../shared/dnd-edition';
import { sortCocSkills } from '../../shared/coc-skill-order';
import { CocSkillOrderSelect, useCocSkillOrder } from './CocSkillOrder';
import { CocCareerEditor } from './CocCareerEditor';
import { CocSkillSuffix, suffixEditorSource } from './CocSkillSuffix';

export function ValidationSummary({
  errors,
  compact = false,
}: {
  errors: string[];
  compact?: boolean;
}) {
  return (
    <div className={`validation-summary ${errors.length ? 'needs-work' : 'valid'}`} role="status">
      {errors.length ? <CircleAlert size={17} /> : <ShieldCheck size={17} />}
      <div>
        <b>{errors.length ? `还有 ${errors.length} 项需要调整` : '数值检查通过'}</b>
        {errors.length > 0 && (
          <ul>
            {errors.slice(0, compact ? 3 : 7).map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        )}
        {errors.length > (compact ? 3 : 7) && (
          <details>
            <summary>查看其余限制</summary>
            <ul>
              {errors.slice(compact ? 3 : 7).map((e) => (
                <li key={e}>{e}</li>
              ))}
            </ul>
          </details>
        )}
        {!errors.length && <p>入席前仍需主持人审核角色设定。</p>}
      </div>
    </div>
  );
}
export function AllocationEditor({
  card,
  policy,
  onChange,
}: {
  card: Character;
  policy: CreationPolicy;
  onChange: (card: Character) => void;
}) {
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<'all' | 'custom' | 'specialties'>('all');
  const [editingKey, setEditingKey] = useState('');
  const [undo, setUndo] = useState<{
    previous: NonNullable<Character['creation']>;
    current: Character['creation'];
    message: string;
  }>();
  const [skillOrder, setSkillOrder] = useCocSkillOrder('allocation', 'occupation');
  const [pinnedSkills, setPinnedSkills] = useState<string[] | null>(null);
  const budgetRef = useRef<HTMLDivElement>(null);
  const ledgerHeaderRef = useRef<HTMLDivElement>(null);
  const addedSkill = useRef('');
  const [floatingBudget, setFloatingBudget] = useState(false);
  const [budgetOffset, setBudgetOffset] = useState(60);
  const a = card.creation;
  useEffect(() => {
    const overview = budgetRef.current;
    const scrollRoot = overview?.closest('.modal-content');
    const tabs = scrollRoot?.querySelector('.editor-tabs');
    const ledgerHeader = ledgerHeaderRef.current;
    if (!overview || !scrollRoot || !ledgerHeader || a?.rule !== 'coc') return;
    let observer: IntersectionObserver | undefined;
    const update = () => {
      const offset = Math.ceil(tabs?.getBoundingClientRect().height ?? 52);
      setBudgetOffset(offset + 8);
      observer?.disconnect();
      observer = new IntersectionObserver(
        () => {
          setFloatingBudget(
            ledgerHeader.getBoundingClientRect().bottom <=
              scrollRoot.getBoundingClientRect().top + offset,
          );
        },
        { root: scrollRoot, rootMargin: `-${offset}px 0px 0px 0px`, threshold: [0, 1] },
      );
      // Keep the floating counters off the occupation and custom skill controls.
      // Also observe the overview for jumps directly to a skill below the fold.
      observer.observe(overview);
      observer.observe(ledgerHeader);
    };
    const resize = new ResizeObserver(update);
    resize.observe(scrollRoot);
    if (tabs) resize.observe(tabs);
    update();
    return () => {
      observer?.disconnect();
      resize.disconnect();
    };
  }, [a?.rule, card.id]);
  const set = (creation: NonNullable<Character['creation']>) =>
    onChange(syncAllocation({ ...card, creation }));
  const errors = validateCreation(card, policy);
  if (!a || a.rule !== card.rule)
    return (
      <div className="legacy-allocation">
        <CircleAlert size={24} />
        <h3>这张旧卡没有记录技能来源</h3>
        <p>原数值仍保留在卡中。开始重新分配会按规则基础值重建技能，建议先导出旧卡备份。</p>
        <button
          className="button primary"
          onClick={() =>
            set(
              card.rule === 'coc'
                ? defaultCocAllocation(card)
                : defaultAllocation(card.rule, card.occupation),
            )
          }
        >
          开始重新分配
        </button>
      </div>
    );
  const replace = (next: Character, message: string) => {
    setUndo({ previous: a, current: next.creation, message });
    setPinnedSkills(null);
    onChange(next);
  };
  const coc = a.rule === 'coc';
  const noPointsSpent =
    coc && !Object.values(a.occupational).some(Boolean) && !Object.values(a.personal).some(Boolean);
  const header = (
    <>
      <div className="prep-section-heading editor-tab-heading">
        <div>
          <span className="mini-label">
            {card.rule === 'dnd'
              ? `SKILLS & PROFICIENCIES · ${getDndEdition(card.dndEdition)}`
              : 'SKILL ALLOCATION · COC 7'}
          </span>
          <h3>技能与熟练</h3>
          <p>
            {card.rule === 'coc'
              ? '基础值 + 职业投入 + 兴趣投入 = 最终技能值'
              : '按来源选择熟练项，检定加值自动计算。'}
          </p>
        </div>
        <div className="editor-tab-actions">
          <button
            className="button secondary compact"
            disabled={noPointsSpent}
            onClick={() => {
              setFilter('all');
              replace(
                resetAllocation(card),
                coc
                  ? '已退回全部职业点和兴趣点，保留职业技能选择。'
                  : '已清除自选熟练和专精，保留固定熟练项。',
              );
            }}
          >
            <RotateCcw size={14} />
            {coc ? '重置点数' : '重置熟练'}
          </button>
          <button
            className="button secondary compact"
            onClick={() => {
              setFilter('all');
              replace(suggestAllocation(card, policy), '已应用建议分配。');
            }}
          >
            <RefreshCw size={14} />
            建议分配
          </button>
        </div>
      </div>
      {undo?.current === a && (
        <div className="editor-action-notice">
          <span role="status">{undo.message}</span>
          <button
            className="text-button"
            onClick={() => {
              set(undo.previous);
              setUndo(undefined);
            }}
          >
            撤销分配
          </button>
        </div>
      )}
    </>
  );
  if (a.rule === 'coc') {
    const profile = cocOccupationProfile(card);
    const budget = cocBudget(card);
    const occupied = new Set(cocOccupationSkillPool(card));
    const definitions = cocSkillDefinitions(card);
    const labels = new Map(definitions.map(({ key, label }) => [key, label]));
    const hasCustom = definitions.some((skill) => skill.source === 'custom');
    const sortedSkills = sortCocSkills(definitions, card, skillOrder);
    if (filter === 'specialties' && skillOrder === 'occupation') {
      // Keep the writable rows together ahead of the long list of preset examples.
      const priority = (skill: (typeof sortedSkills)[number]) =>
        (occupied.has(skill.key) ? 2 : 0) +
        Number(
          skill.key === 'lore' ||
            skill.key === 'artCraft' ||
            skill.source === 'custom' ||
            !!card.cocCareer?.skillSuffixes?.[skill.key],
        );
      sortedSkills.sort((a, b) => priority(b) - priority(a));
    }
    const skillRanks = pinnedSkills ? new Map(pinnedSkills.map((key, i) => [key, i])) : null;
    const displaySkills = skillRanks
      ? [...sortedSkills].sort(
          (a, b) => (skillRanks.get(a.key) ?? 999) - (skillRanks.get(b.key) ?? 999),
        )
      : sortedSkills;
    const options = occupationOptions(profile, card);
    const term = search.trim().toLocaleLowerCase();
    const filteredSkills = displaySkills.filter((skill) => {
      const family = skill.family ?? skill.key;
      if (filter === 'specialties' && family !== 'artCraft' && family !== 'lore') return false;
      if (filter === 'custom' && hasCustom && skill.source !== 'custom') return false;
      const category =
        family === 'artCraft'
          ? '技艺 艺术／手艺'
          : skill.family
            ? COC_SKILL_FAMILIES[skill.family]
            : '';
      return (
        skill.key === editingKey ||
        skill.label.toLocaleLowerCase().includes(term) ||
        category.includes(term)
      );
    });
    const optional = profile ? cocOptionalOccupationSlots(profile, card) : new Set<number>();
    const restrictedInterest = policy.allowInterestOnOccupation === false;
    const invalidInterest =
      restrictedInterest && [...occupied].some((key) => (a.personal[key] ?? 0) > 0);
    const updatePoints = (key: string, pool: 'occupational' | 'personal', value: number) =>
      set({
        ...a,
        [pool]: { ...a[pool], [key]: Math.max(0, Math.min(99, Math.trunc(value) || 0)) },
      });
    return (
      <div className="allocation-editor">
        {header}
        <div
          className="point-budgets"
          ref={budgetRef}
          style={{ scrollMarginTop: budgetOffset + 8 }}
        >
          <Budget
            label="职业点"
            spent={budget.spentOccupation}
            total={budget.occupational}
            detail={
              profile?.bonus.length
                ? `EDU × 2 + ${a.occupationAttribute.toUpperCase()} × 2`
                : 'EDU × 4'
            }
          />
          <Budget
            label="兴趣点"
            spent={budget.spentPersonal}
            total={budget.personal}
            detail="INT × 2"
          />
          <div className="point-budget">
            <span>信用评级</span>
            <b>{profile ? `${profile.credit[0]}–${profile.credit[1]}` : '先选职业'}</b>
            <small>合计须在职业范围内</small>
          </div>
        </div>
        <div
          className={`budget-follow ${floatingBudget ? 'is-visible' : ''}`}
          style={{ top: budgetOffset }}
          aria-hidden={!floatingBudget}
        >
          <div
            className="budget-float"
            role={floatingBudget ? 'status' : undefined}
            aria-label="剩余分配点数"
          >
            <div className={budget.spentOccupation > budget.occupational ? 'over-budget' : ''}>
              <span>职业点剩余</span>
              <strong>{budget.occupational - budget.spentOccupation}</strong>
            </div>
            <div className={budget.spentPersonal > budget.personal ? 'over-budget' : ''}>
              <span>兴趣点剩余</span>
              <strong>{budget.personal - budget.spentPersonal}</strong>
            </div>
            <button
              className="icon-button small"
              tabIndex={floatingBudget ? 0 : -1}
              aria-label="返回点数总览"
              onClick={() =>
                budgetRef.current?.scrollIntoView({
                  block: 'start',
                  behavior: matchMedia('(prefers-reduced-motion: reduce)').matches
                    ? 'instant'
                    : 'smooth',
                })
              }
            >
              <ArrowUp size={16} />
            </button>
          </div>
        </div>
        <details className="allocation-options" open={!profile}>
          <summary>
            职业技能范围{' '}
            <span>
              {profile?.name ?? '请先在角色资料中选择职业'}
              {profile && ` · ${options.length} 个位置`}
            </span>
          </summary>
          {profile && (
            <>
              {profile.bonus.length > 0 && (
                <label className="field">
                  职业点计算属性
                  <select
                    value={a.occupationAttribute}
                    onChange={(e) => set({ ...a, occupationAttribute: e.target.value })}
                  >
                    {profile.bonus.map((key) => (
                      <option key={key} value={key}>
                        {key.toUpperCase()} · {card.attributes[key]}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="occupation-slots">
                {options.map((options, i) => (
                  <label className="field" key={i}>
                    职业技能 {i + 1}
                    <select
                      aria-label={`职业技能 ${i + 1}`}
                      value={a.occupationSkills[i] ?? ''}
                      onChange={(e) => {
                        const next = changeCocSkillSlot(card, i, e.target.value);
                        const returned = budget.spentOccupation - cocBudget(next).spentOccupation;
                        if (returned) replace(next, `已退回原技能的 ${returned} 点职业点。`);
                        else onChange(next);
                      }}
                    >
                      <option value="">{optional.has(i) ? '不选择（可选）' : '请选择'}</option>
                      {options.map((key) => (
                        <option
                          key={key}
                          value={key}
                          disabled={a.occupationSkills.some((entry, j) => j !== i && entry === key)}
                        >
                          {labels.get(key)}
                        </option>
                      ))}
                    </select>
                  </label>
                ))}
              </div>
              <p className="subtle-note">
                同一技能只能选一次。更换后，不再属于职业范围的技能会退回职业点。
                {profile.reference &&
                  !card.cocCareer?.specializationsEnabled &&
                  '未启用专长时，同类技能的重复位置合并；启用后可分别分配。'}
                {profile.additionalSkills?.length
                  ? '此职业允许向多个艺术／手艺专长投入职业点。'
                  : ''}
              </p>
            </>
          )}
        </details>
        <CocCareerEditor
          key={card.id}
          card={card}
          onChange={onChange}
          skillsOnly
          onSkillSaved={() => {
            setSearch('');
            setFilter('custom');
          }}
        />
        <div className="allocation-filter">
          <input
            aria-label="搜索分配技能"
            placeholder="搜索技能名称…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <span>技能上限 {policy.cocSkillCap} · 单项范围优先</span>
        </div>
        <div className="allocation-skill-tools">
          <label className="coc-toggle">
            <input
              type="checkbox"
              checked={filter === 'specialties'}
              onChange={(event) => {
                setSearch('');
                setFilter(event.target.checked ? 'specialties' : 'all');
              }}
            />
            仅看学问与技艺
          </label>
          {hasCustom && (
            <label className="coc-toggle">
              <input
                type="checkbox"
                checked={filter === 'custom'}
                onChange={(event) => setFilter(event.target.checked ? 'custom' : 'all')}
              />
              仅看自定义
            </label>
          )}
          <CocSkillOrderSelect value={skillOrder} onChange={setSkillOrder} />
        </div>
        {restrictedInterest && (
          <div className="allocation-policy-note">
            <p>本房间专点专用：兴趣点不能投入职业技能或信用评级。</p>
            {invalidInterest && (
              <button
                className="button secondary compact"
                onClick={() =>
                  set({
                    ...a,
                    personal: Object.fromEntries(
                      Object.entries(a.personal).map(([key, value]) => [
                        key,
                        occupied.has(key) ? 0 : value,
                      ]),
                    ),
                  })
                }
              >
                退回职业技能上的兴趣点
              </button>
            )}
          </div>
        )}
        <div
          className="allocation-ledger"
          onFocusCapture={(event) => {
            if (event.target instanceof HTMLInputElement && !pinnedSkills)
              setPinnedSkills(sortedSkills.map((skill) => skill.key));
          }}
          onBlurCapture={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) setPinnedSkills(null);
          }}
        >
          <div className="allocation-row ledger-head" ref={ledgerHeaderRef}>
            <span>技能 / 基础</span>
            <span>职业点</span>
            <span>兴趣点</span>
            <span>合计</span>
          </div>
          {!filteredSkills.length && (
            <p className="subtle-note">没有匹配的技能，可在上方添加自定义技能。</p>
          )}
          {filteredSkills.map((skill) => {
            const source = suffixEditorSource(skill);
            const base = cocSkillBase(card, skill),
              total = card.skills[skill.key] ?? base;
            const range = skillRange(policy, skill.key);
            const mythosLocked = skill.key === 'cthulhuMythos' && !policy.allowMythos;
            const slots =
              skill.source === 'custom' && !occupied.has(skill.key) && profile
                ? options.flatMap((choices, i) => (choices.includes(skill.key) ? [i + 1] : []))
                : null;
            return (
              <div
                className={`allocation-row ${total > range.max || total < range.min ? 'out-of-range' : ''}`}
                key={skill.key}
                ref={
                  skill.source === 'custom'
                    ? (row) => {
                        if (row && addedSkill.current === skill.key) {
                          row.scrollIntoView({ block: 'center' });
                          addedSkill.current = '';
                        }
                      }
                    : undefined
                }
              >
                <span
                  className="allocation-skill"
                  onFocus={source ? () => setEditingKey(skill.key) : undefined}
                  onBlur={source ? () => setEditingKey('') : undefined}
                >
                  {source ? (
                    <CocSkillSuffix
                      card={card}
                      source={source}
                      existing={skill.source === 'custom' ? skill : undefined}
                      onChange={onChange}
                      onAdd={(next, key) => {
                        addedSkill.current = key;
                        setPinnedSkills(null);
                        setSearch('');
                        setFilter('specialties');
                        onChange(next);
                      }}
                    />
                  ) : (
                    <b>{skill.label}</b>
                  )}
                  <small>
                    基础 {base} · 范围 {range.min}–{range.max}
                    {occupied.has(skill.key) && ' · 职业'}
                    {slots &&
                      (slots.length ? ` · 可选职业位置 ${slots.join('、')}` : ' · 仅限兴趣点')}
                  </small>
                </span>
                <input
                  aria-label={`${skill.label}职业点`}
                  type="number"
                  min={0}
                  max={Math.max(0, range.max - base - (a.personal[skill.key] ?? 0))}
                  disabled={!occupied.has(skill.key) || mythosLocked}
                  value={a.occupational[skill.key] ?? 0}
                  onChange={(e) => updatePoints(skill.key, 'occupational', Number(e.target.value))}
                />
                <input
                  aria-label={`${skill.label}兴趣点`}
                  type="number"
                  min={0}
                  max={Math.max(0, range.max - base - (a.occupational[skill.key] ?? 0))}
                  disabled={mythosLocked || (restrictedInterest && occupied.has(skill.key))}
                  value={a.personal[skill.key] ?? 0}
                  onChange={(e) => updatePoints(skill.key, 'personal', Number(e.target.value))}
                />
                <strong aria-label={`${skill.label}最终值`}>{total}</strong>
              </div>
            );
          })}
        </div>
        <p className="subtle-note">
          {policy.requireAllPoints
            ? '主持人要求用完两类点数。'
            : '可以保留未分配点数；超支无法通过。'}{' '}
          同类专长分别计点。要投入职业点，请先在「职业技能范围」选择对应的技能。
        </p>
        <ValidationSummary errors={errors} />
      </div>
    );
  }
  const cls = dndClassRule(card);
  const background = dndBackground(card);
  const ancestry = dndAncestry(card);
  const toggle = (field: keyof Omit<DndAllocation, 'rule'>, key: string) =>
    set({
      ...a,
      [field]: a[field].includes(key) ? a[field].filter((s) => s !== key) : [...a[field], key],
    });
  const group = (
    label: string,
    field: keyof Omit<DndAllocation, 'rule'>,
    choices: string[],
    limit: number,
    helper?: string,
    locked = false,
  ) => (
    <fieldset className="proficiency-group">
      <legend>
        {label}
        <span>
          {a[field].length} / {limit}
        </span>
      </legend>
      {helper && <p>{helper}</p>}
      <div className="proficiency-choices">
        {choices.map((key) => {
          const checked = a[field].includes(key);
          return (
            <label key={key} className={checked ? 'selected' : ''}>
              <input
                type="checkbox"
                checked={checked}
                disabled={locked || (!checked && a[field].length >= limit)}
                onChange={() => toggle(field, key)}
              />
              <span>
                {
                  (field === 'extraSaves' ? DND_ATTRIBUTES : DND_SKILLS).find((s) => s.key === key)
                    ?.label
                }
              </span>
              {checked && <Check size={13} />}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
  return (
    <div className="allocation-editor">
      {header}
      <div className="fixed-saves">
        <ShieldCheck size={18} />
        <span>职业豁免熟练</span>
        <b>
          {dndSaves(card)
            .map((key) => DND_ATTRIBUTES.find((s) => s.key === key)?.label)
            .join(' / ') || '请先选择职业'}
        </b>
      </div>
      {group(
        '职业技能',
        'classSkills',
        cls?.skills ?? [],
        cls?.count ?? 0,
        '从本职业允许的技能中选择。',
      )}
      {group(
        '背景技能',
        'backgroundSkills',
        background?.skills ?? DND_SKILLS.map((s) => s.key),
        2,
        background
          ? `${background.name}：固定背景技能。属性候选 ${background.abilities.map((key) => DND_ATTRIBUTES.find((attribute) => attribute.key === key)?.label).join('、')}；起源专长：${background.feat}。`
          : '按自定义或经主持人批准的背景选择两项；背景故事由主持人审核。',
        !!background,
      )}
      {ancestry.fixed.length > 0 && (
        <p className="helper-callout">
          种族自动获得：
          {ancestry.fixed.map((s) => DND_SKILLS.find((k) => k.key === s)?.label).join('、')}
        </p>
      )}
      {ancestry.choices > 0 &&
        group('种族自选技能', 'ancestrySkills', ancestry.skills, ancestry.choices)}
      {(replacementCount(card) > 0 || a.replacementSkills.length > 0) &&
        group(
          '重复来源的替代熟练',
          'replacementSkills',
          DND_SKILLS.map((s) => s.key),
          replacementCount(card),
          '同一熟练来自多个来源时，选择其他技能替代。',
        )}
      {(policy.dndExtraSkills > 0 || a.extraSkills.length > 0) &&
        group(
          '主持人额外技能名额',
          'extraSkills',
          DND_SKILLS.map((s) => s.key),
          policy.dndExtraSkills,
        )}
      {(policy.dndExtraSaves > 0 || a.extraSaves.length > 0) &&
        group(
          '主持人额外豁免名额',
          'extraSaves',
          DND_ATTRIBUTES.map((s) => s.key).filter((s) => !dndSaves(card).includes(s)),
          policy.dndExtraSaves,
        )}
      {(expertiseLimit(card) > 0 || a.expertise.length > 0) &&
        group(
          '技能专精',
          'expertise',
          expertiseOptions(card),
          expertiseLimit(card),
          getDndEdition(card.dndEdition) === '2024'
            ? '按本版职业选择足额的技能专精，熟练加值翻倍。'
            : '熟练加值翻倍；工具专精可记在笔记中，因此无需用满技能名额。',
        )}
      <div className="derived-skills">
        {DND_SKILLS.map((s) => (
          <span key={s.key}>
            {s.label}
            <b>
              {dndSkillModifier(card, s.key) >= 0 ? '+' : ''}
              {dndSkillModifier(card, s.key)}
            </b>
          </span>
        ))}
      </div>
      <p className="subtle-note">
        其他职业特性、专长或兼职带来的熟练，需主持人授予额外名额并审核；不会自动授予未经确认的能力。
      </p>
      <ValidationSummary errors={errors} />
    </div>
  );
}
function Budget({
  label,
  spent,
  total,
  detail,
}: {
  label: string;
  spent: number;
  total: number;
  detail: string;
}) {
  return (
    <div className={`point-budget ${spent > total ? 'over-budget' : ''}`}>
      <span>{label}剩余</span>
      <b>
        {total - spent}
        <small> / {total}</small>
      </b>
      <small>
        {detail} · 已用 {spent}
      </small>
      <div className="budget-track">
        <i style={{ width: `${Math.min(100, (spent / Math.max(total, 1)) * 100)}%` }} />
      </div>
    </div>
  );
}
