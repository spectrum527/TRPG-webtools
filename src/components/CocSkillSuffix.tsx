import { useState } from 'react';
import { Check, Plus, X } from 'lucide-react';
import {
  COC_CUSTOM_SKILL_LIMIT,
  COC_SKILL_SUFFIX_LIMIT,
  CocCareerSchema,
  DEFAULT_COC_CAREER,
  cocSuffixSource,
  cocSuffixedLabel,
  type CocCareer,
  type CocSkillDefinition,
} from '../../shared/coc-career';
import { addCocSpecialty } from '../../shared/creation';
import type { Character } from '../../shared/types';
import { CocSpecializationNotice } from './CocCareerEditor';

// Extra rows use the same portable custom skill format as the career editor.
// Leave a free-form custom name alone unless it uses the full category prefix.
export function suffixEditorSource(skill: CocSkillDefinition) {
  if (skill.source !== 'custom') return cocSuffixSource(skill.key);
  if (!skill.family) return;
  const parent = cocSuffixSource(skill.family);
  if (parent && skill.label.startsWith(`${parent.label}（`) && skill.label.endsWith('）'))
    return parent;
}

export function CocSkillSuffix({
  card,
  source,
  existing,
  onChange,
  onAdd,
}: {
  card: Character;
  source: CocSkillDefinition;
  existing?: CocSkillDefinition;
  onChange: (card: Character) => void;
  onAdd: (card: Character, key: string) => void;
}) {
  const { key, label } = source;
  const career = card.cocCareer ?? DEFAULT_COC_CAREER;
  const suffix = career.skillSuffixes?.[key] ?? '';
  const root = key === 'artCraft' || key === 'lore';
  const title = key === 'artCraft' ? '技艺' : label;
  const action = existing ? `修改${existing.label}` : `新增${title}`;
  const [editing, setEditing] = useState(false);
  const [extra, setExtra] = useState<string | null>(null);
  const [error, setError] = useState('');

  // Editing the original row changes no allocation, even on an incomplete card.
  const rename = (value: string) => {
    const skillSuffixes = { ...career.skillSuffixes };
    if (value.trim()) skillSuffixes[key] = value;
    else delete skillSuffixes[key];
    const next: CocCareer = { ...career, skillSuffixes };
    if (!Object.keys(skillSuffixes).length) delete next.skillSuffixes;
    onChange({ ...card, cocCareer: next });
  };

  // A second specialty needs its own point pools, unlike a suffix on the first.
  const saveExtra = () => {
    if ((key !== 'artCraft' && key !== 'lore') || !extra?.trim()) return;
    try {
      if (existing) {
        const name = cocSuffixedLabel(label, extra);
        const parsed = CocCareerSchema.safeParse({
          ...career,
          customSkills: career.customSkills.map((s) =>
            s.key === existing.key ? { ...s, label: name } : s,
          ),
        });
        if (!parsed.success) throw new Error(parsed.error.issues[0].message);
        onChange({ ...card, cocCareer: parsed.data });
      } else {
        const result = addCocSpecialty(card, key, extra);
        onAdd(result.card, result.key);
      }
      setExtra(null);
      setError('');
    } catch (cause) {
      setError((cause as Error).message);
    }
  };

  return (
    <>
      {existing ? (
        extra === null && (
          <span className="skill-suffix">
            <b>{existing.label}</b>
            <button
              type="button"
              className="text-button"
              aria-label={`${action}后缀`}
              onClick={() => setExtra(existing.label.slice(label.length + 1, -1))}
            >
              改后缀
            </button>
          </span>
        )
      ) : (
        <span className="skill-suffix">
          <b>{label}</b>
          {root || suffix || editing ? (
            <span className="suffix-field">
              （
              <input
                aria-label={`${title}后缀`}
                placeholder={key === 'lore' ? '如民俗' : key === 'artCraft' ? '如篆刻' : '填写后缀'}
                maxLength={COC_SKILL_SUFFIX_LIMIT}
                value={suffix}
                autoFocus={!root && editing}
                onFocus={() => setEditing(true)}
                onChange={(e) => rename(e.target.value)}
                onBlur={() => {
                  if (suffix !== suffix.trim()) rename(suffix.trim());
                  setEditing(false);
                }}
              />
              ）
            </span>
          ) : (
            <button
              type="button"
              className="text-button"
              aria-label={`给${label}加后缀`}
              onClick={() => setEditing(true)}
            >
              加后缀
            </button>
          )}
          {root && extra === null && (
            <button
              type="button"
              className="text-button"
              disabled={career.customSkills.length >= COC_CUSTOM_SKILL_LIMIT}
              onClick={() => setExtra('')}
              aria-label={`再加一项${title}`}
              title={
                career.customSkills.length >= COC_CUSTOM_SKILL_LIMIT
                  ? '自定义技能已达上限'
                  : `再加一项${title}`
              }
            >
              <Plus size={14} /> 再加一项
            </button>
          )}
        </span>
      )}
      {extra !== null && (
        <span className="suffix-extra">
          <span className="skill-suffix">
            <b>{label}</b>
            <span className="suffix-field">
              （
              <input
                aria-label={`${action}后缀`}
                placeholder="填写后缀"
                maxLength={COC_SKILL_SUFFIX_LIMIT}
                value={extra}
                autoFocus
                onChange={(e) => {
                  setExtra(e.target.value);
                  setError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    saveExtra();
                  }
                }}
              />
              ）
            </span>
            <button
              type="button"
              className="icon-button small"
              disabled={!extra.trim()}
              onClick={saveExtra}
              aria-label={`确认${action}`}
            >
              <Check size={16} />
            </button>
            <button
              type="button"
              className="icon-button small"
              onClick={() => {
                setExtra(null);
                setError('');
              }}
              aria-label={`取消${action}`}
            >
              <X size={16} />
            </button>
          </span>
          {error ? (
            <small role="alert">{error}</small>
          ) : (
            !existing && (
              <small>
                <CocSpecializationNotice card={card} />
                新增项单独计点，可在「自定义技能」中移除。
              </small>
            )
          )}
        </span>
      )}
    </>
  );
}
