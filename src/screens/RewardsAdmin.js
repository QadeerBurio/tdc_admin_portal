// src/screens/RewardsAdmin.js
// Rewards (design/portal/AdRewards): brand perks students unlock with crew points.
import React, { useEffect, useState, useMemo } from 'react';
import { engagementApi } from '../services/api';
import VoucherCampaigns from "./VoucherCampaigns";
import { StepCard } from "./pushUi";
import Ico from '../portal/Ico';
import { PageHeader, PageLoading, Button, Field, FileUpload, Input, Textarea, Select, Dropdown, Checkbox, StatCard, Modal, Table, EmptyState, Pill, toast, confirmDialog } from '../portal/kit';
import './styles/RewardsAdmin.css';
import { uploadImage, IMAGE_TYPES, MAX_IMAGE_BYTES } from './events/eventsApi';
import { REDEEM_LABELS, redeemMethodOf, rewardRedeemsBy, redeemMethodsOf, METHOD_CHOICES, choiceOf } from "../portal/redeemMethod";

function studentLabel(student) {
  return typeof student === 'object' && student
    ? [student.name || 'Student', student.rollNo, student.universityName].filter(Boolean).join(' \u00b7 ')
    : 'Selected student';
}

const studentId = (student) => student?._id || student;
const cityName = (city) => city.replace(/\b\w/g, letter => letter.toUpperCase());
const benefitLabel = (benefit) => benefit?.kind === 'percent' ? `${benefit.value}% off`
  : benefit?.kind === 'amount' ? `PKR ${benefit.value.toLocaleString()} off`
    : benefit?.kind === 'item' ? benefit.item : '';

function AudiencePicker({ label, selected, options, onChange }) {
  return (
    <Field label={label}>
      <Dropdown value="" searchable placeholder={`Add ${label.toLowerCase()}`}
        options={options.filter(option => !selected.includes(option.value))}
        onChange={(value) => { if (value) onChange([...selected, value]); }} />
      <div className="rw-audience-chips">
        {selected.map(value => (
          <Button key={value} size="sm" variant="secondary" icon="close"
            onClick={() => onChange(selected.filter(item => item !== value))}>
            {options.find(option => option.value === value)?.label || value}
          </Button>
        ))}
      </div>
    </Field>
  );
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const toPakistanInput = value => value ? new Date(Date.parse(value) + 5 * 3600000).toISOString().slice(0, 16) : '';
const fromPakistanInput = value => value ? `${value}:00+05:00` : undefined;
const itemKinds = ['item', 'bogo', 'combo', 'upgrade', 'entry', 'custom'];
const valueKinds = ['percent', 'amount', 'combo', 'cashback'];
const cappedKinds = ['percent', 'combo', 'bogo'];
const emptyVoucher = { validHours: "", regularDiscountPercent: "", weeklyCap: "", genderStock: {}, branchStock: {}, orderModes: [], eligibleItems: '', excludedItems: '', poolOnly: false, claimStartsAt: '', claimEndsAt: '', hardEndsAt: '', blackoutDates: '',  totalStock: '', dailyCap: '', minimumOrder: '', universityStock: {}, branchIds: [], weekdays: [], startTime: '', endTime: '', dineInOnly: false };

// How students redeem a reward (feat/redeem-method): one required choice. "qr" is a QR brand voucher (the student
// scans the brand's counter QR), "code" a promo code the brand looks up (portal/redeemMethod).
export { REDEEM_LABELS, redeemMethodOf };
const STATUS_TONE = { active: 'yellow', used: 'ink', expired: 'sand', cancelled: 'red' };

export default function RewardsAdmin() {
  const [rewards, setRewards] = useState([]);
  const [brands, setBrands] = useState([]);
  const [audienceOptions, setAudienceOptions] = useState({ universities: [], cities: [] });
  const [audienceError, setAudienceError] = useState('');
  const [preview, setPreview] = useState(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [loading, setLoading] = useState(true);

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const [drawerReward, setDrawerReward] = useState(null);
  const [redemptions, setRedemptions] = useState([]);
  const [redemptionsLoading, setRedemptionsLoading] = useState(false);
  const [redemptionsError, setRedemptionsError] = useState('');

  const [studentQuery, setStudentQuery] = useState('');
  const [studentMatches, setStudentMatches] = useState([]);
  const [studentSearchStatus, setStudentSearchStatus] = useState('');
  const [saving, setSaving] = useState(false);
  const [imageFile, setImageFile] = useState(null);
  const [imageError, setImageError] = useState('');

  const emptyForm = {
    title: '',
    description: '',
    image: '',
    costPoints: 500,
    claimMode: 'points',
    benefitKind: '',
    benefitValue: '',
    minBillAmount: '',
    maxDiscountAmount: '',
    legacyMaxBillAmount: null,
    benefitItem: '',
    buyQty: 1,
    getQty: 1,
    stock: '',
    perUserLimit: 1,
    perUserUnlimited: false,
    validDays: 30,
    rewardType: '', // 'voucher' (brand voucher) or 'campaign' (reward campaign) (feat/redeem-methods)
    redeemChoice: '', // 'qr', 'code' or 'both'
    active: true,
    brandScope: 'selected', // "All brands" is gone for new rewards (feat/brand-privacy)
    brands: [],
    brandTerms: {},
    voucherType: false,
    voucher: emptyVoucher,
    redemptionMode: 'shared',
    genders: [],
    audience: 'all',
    students: [],
    universities: [],
    cities: [],
  };
  const [form, setForm] = useState(emptyForm);

  // ─── Load rewards + brands ────────────────────────────
  const load = async () => {
    setLoading(true);
    try {
      const [list, brandList] = await Promise.all([
        engagementApi.listRewards().catch(() => []),
        engagementApi.listBrands
          ? engagementApi.listBrands().catch(() => [])
          : Promise.resolve([]),
      ]);
      setRewards(Array.isArray(list) ? list : []);
      setBrands(Array.isArray(brandList) ? brandList : []);
    } catch (e) {
      console.error('[RewardsAdmin] load error:', e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
  }, []);

  useEffect(() => {
    const q = studentQuery.trim();
    if (!open || form.audience !== 'targeted' || q.length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const matches = await engagementApi.searchRewardStudents(q, controller.signal);
        if (controller.signal.aborted) return;
        setStudentMatches(matches);
        setStudentSearchStatus(matches.length ? '' : 'No students match this search.');
      } catch {
        if (!controller.signal.aborted) setStudentSearchStatus('Could not search. Change your search to try again.');
      }
    }, 250);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [open, form.audience, studentQuery]);

  const changeStudentQuery = (value) => {
    setStudentQuery(value);
    setStudentMatches([]);
    setStudentSearchStatus(value.trim().length >= 2 ? 'Searching students...' : '');
  };

  // ─── Stats ────────────────────────────────────────────
  const stats = useMemo(() => {
    const total = rewards.length;
    const active = rewards.filter((r) => r.active).length;
    const totalRedeemed = rewards.reduce(
      (s, r) => s + (r.stats?.redeemed || 0),
      0
    );
    const brandLocked = rewards.filter((r) => Array.isArray(r.brands) ? r.brands.length > 0 : !!r.brand).length;
    return { total, active, totalRedeemed, brandLocked };
  }, [rewards]);

  // ─── Openers ──────────────────────────────────────────
  const openCreate = () => {
    setEditing(null);
    setForm(emptyForm);
    changeStudentQuery('');
    setImageFile(null);
    setImageError('');
    setPreview(null);
    setOpen(true);
  };

  const openEdit = (r) => {
    setEditing(r);
    setForm({
      title: r.title || '',
      description: r.description || '',
      image: r.image || '',
      costPoints: r.costPoints ?? 500,
      claimMode: r.claimMode || 'points',
      benefitKind: r.benefit?.kind || '',
      buyQty: r.benefit?.buyQty ?? 1,
      getQty: r.benefit?.getQty ?? 1,
      benefitValue: r.benefit?.value ?? '',
      minBillAmount: r.benefit?.minBillAmount ?? '',
      maxDiscountAmount: r.benefit?.maxDiscountAmount ?? '',
      legacyMaxBillAmount: r.benefit?.maxBillAmount ?? null,
      benefitItem: r.benefit?.item || '',
      stock: r.stock ?? '',
      // 0 = no limit per student (saved through the "unlimited" box; a typed 0 is refused)
      perUserLimit: r.perUserLimit || 1,
      perUserUnlimited: r.perUserLimit === 0,
      validDays: r.validDays ?? 30,
      rewardType: r.voucher ? 'voucher' : 'campaign',
      redeemChoice: choiceOf(redeemMethodsOf(r)),
      active: r.active !== false,
      brandScope: (Array.isArray(r.brands) ? r.brands.length : r.brand) ? 'selected' : 'all',
      brands: Array.isArray(r.brands) ? r.brands.map(brand => brand._id || brand) : r.brand ? [r.brand._id || r.brand] : [],
      brandTerms: Object.fromEntries((r.brandTerms || []).map(row => [studentId(row.brand), {
        percentage: row.benefit?.value ?? '', minimum: row.benefit?.minBillAmount ?? '',
        maximum: row.benefit?.maxDiscountAmount ?? '', stock: row.stock ?? '',
        limit: row.perUserLimit ?? '', terms: row.terms || '',
      }])),
      voucherType: !!r.voucher,
      voucher: r.voucher ? { ...emptyVoucher, ...r.voucher,
        // "dine-in only" is an order type now (feat/rewards-forms): a QR voucher saved with the old checkbox opens with it
        orderModes: r.voucher.orderModes?.length ? r.voucher.orderModes : r.voucher.version === 2 && r.voucher.dineInOnly ? ['dine_in'] : [],
        claimStartsAt: toPakistanInput(r.voucher.claimStartsAt), claimEndsAt: toPakistanInput(r.voucher.claimEndsAt),
        hardEndsAt: toPakistanInput(r.voucher.hardEndsAt), blackoutDates: (r.voucher.blackoutDates || []).join(', '),
        eligibleItems: (r.voucher.eligibleItems || []).join('\n'), excludedItems: (r.voucher.excludedItems || []).join('\n'),
        genderStock: Object.fromEntries((r.voucher.genderStock || []).map(row => [row.gender, row.stock])),
        branchStock: Object.fromEntries((r.voucher.branchStock || []).map(row => [row.branch, row.stock])),
        universityStock: Object.fromEntries((r.voucher.universityStock || []).map(row => [row.university, row.stock])) } : emptyVoucher,
      redemptionMode: r.redemptionMode || 'shared',
      genders: r.audience?.genders || [],
      audience: r.recipientStudent || Object.entries(r.audience || {}).some(([key, values]) => Array.isArray(values) && values.length) ? 'targeted' : 'all',
      students: r.audience?.students?.length ? r.audience.students : r.recipientStudent ? [r.recipientStudent] : [],
      universities: r.audience?.universities || [],
      cities: r.audience?.cities || [],
    });
    changeStudentQuery('');
    setImageFile(null);
    setImageError('');
    setPreview(null);
    setOpen(true);
  };

  // ─── Save ─────────────────────────────────────────────
  const selectImage = (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (event.target.value) event.target.value = '';
    if (!IMAGE_TYPES.includes(file.type) || file.size > MAX_IMAGE_BYTES) {
      setImageError('Choose a JPG, PNG, WebP or GIF up to 5 MB.');
      return;
    }
    setImageError('');
    setImageFile(file);
  };

  const voucherBrand = form.voucherType ? form.brands[0] : undefined;
  useEffect(() => {
    if (!open || (form.audience !== 'targeted' && !form.voucherType)) return;
    let active = true;
    engagementApi.rewardAudienceOptions(voucherBrand).then(options => {
      if (!active) return;
      setAudienceOptions(options);
      setAudienceError('');
    }).catch(() => { if (active) setAudienceError('Could not load universities, cities or branches. Reopen the form to retry.'); });
    return () => { active = false; };
  }, [open, form.audience, form.voucherType, voucherBrand]);

  const setVoucher = (key, value) => setForm(previous => ({ ...previous, voucher: { ...previous.voucher, [key]: value } }));

  const audience = form.audience === 'all' ? { students: [], universities: [], cities: [], genders: [] } : {
    students: form.students.map(studentId), universities: form.universities, cities: form.cities, genders: form.genders,
  };
  const audienceKey = JSON.stringify(audience);
  const missingTarget = form.audience === 'targeted' && !Object.values(audience).some(values => values.length);

  const previewAudience = async () => {
    if (missingTarget) return;
    setPreviewLoading(true);
    try {
      const { count } = await engagementApi.previewRewardAudience(audience);
      setPreview({ key: audienceKey, count });
    } catch (e) {
      toast(e?.response?.data?.message || 'Could not count eligible students.', 'bad');
    } finally {
      setPreviewLoading(false);
    }
  };

  // red (bad) and orange (warn) notes above "Active" (feat/rewards-forms): stock 0, dates in the past or out of order,
  // stock splits that don't add up to the total
  const formWarnings = (() => {
    const out = [];
    const num = (v) => (v === '' || v == null ? null : Number(v));
    // a brand voucher by promo code only: older app versions hide a voucher's code (feat/redeem-methods)
    if (form.voucherType && form.redeemChoice === 'code') out.push({ tone: 'warn', text: "Students on older app versions won't see this code. Use Both until everyone has updated." });
    const total = form.voucherType ? num(form.voucher.totalStock) : num(form.stock);
    if (total === 0) out.push({ tone: 'bad', text: 'Stock is 0: nobody can claim this reward.' });
    if (form.voucherType) {
      const when = (key) => (form.voucher[key] ? new Date(fromPakistanInput(form.voucher[key])).getTime() : null);
      const [opens, closes, last] = [when('claimStartsAt'), when('claimEndsAt'), when('hardEndsAt')];
      const now = Date.now();
      if (closes != null && closes < now) out.push({ tone: 'bad', text: 'The claim window has already closed.' });
      if (last != null && last < now) out.push({ tone: 'bad', text: 'The final redemption deadline has already passed.' });
      if (opens != null && closes != null && closes <= opens) out.push({ tone: 'bad', text: 'The claim window closes before it opens.' });
      if (closes != null && last != null && last < closes) out.push({ tone: 'bad', text: 'The final redemption deadline is before the claim window closes.' });
      if (total != null && total > 0) {
        for (const [label, split] of [['University allocations', form.voucher.universityStock], ['Gender allocations', form.voucher.genderStock], ['Branch stock', form.voucher.branchStock]]) {
          const values = Object.values(split || {}).filter((v) => v !== '' && v != null).map(Number);
          const sum = values.reduce((a, b) => a + b, 0);
          if (values.length && sum !== total) out.push({ tone: 'warn', text: `${label} add up to ${sum.toLocaleString()}, not the total stock of ${total.toLocaleString()}.` });
        }
      }
    }
    return out;
  })();
  // an older reward saved for all brands keeps that choice while editing; new rewards never get it (feat/brand-privacy)
  const editingPlatformWide = !!editing && !(Array.isArray(editing.brands) ? editing.brands.length : editing.brand);
  const save = async () => {
    if (saving) return;
    if (!form.title.trim()) return toast('Enter a reward title.', 'bad');
    if (!form.rewardType) return toast('Choose the reward type: brand voucher or reward campaign.', 'bad');
    if (!form.redeemChoice) return toast('Choose how students redeem this reward: QR at counter, promo code or both.', 'bad');
    const qrVoucher = form.voucherType && (!editing || editing.voucher?.version === 2);
    const costPoints = qrVoucher || form.claimMode === 'free' ? 0 : Number(form.costPoints);
    if (!qrVoucher && form.claimMode === 'points' && (!Number.isSafeInteger(costPoints) || costPoints < 1)) return toast('Enter a positive whole number of points.', 'bad');
    if (!imageFile && form.image && !/^https:\/\//i.test(form.image.trim())) return toast('Enter an image link starting with https://.', 'bad');
    if (missingTarget) return toast('Select at least one student, university, city or gender.', 'bad');
    if (form.brandScope === 'selected' && !form.brands.length) return toast('Select at least one brand.', 'bad');
    if (form.redemptionMode === 'per_brand' && (form.brandScope !== 'selected' || form.brands.length < 2)) return toast('Select at least two brands for one redemption per brand.', 'bad');
    const perUserLimit = Number(form.perUserLimit);
    if (form.redemptionMode !== 'per_brand' && !form.perUserUnlimited && (!Number.isSafeInteger(perUserLimit) || perUserLimit < 1)) {
      return toast('Enter a per-user limit of at least 1, or tick "unlimited per student".', 'bad');
    }
    const hasBillLimit = form.benefitKind === 'percent' && form.minBillAmount !== '';
    const minBillAmount = Number(form.minBillAmount);
    const hasMaxDiscount = cappedKinds.includes(form.benefitKind) && form.maxDiscountAmount !== '';
    const maxDiscountAmount = Number(form.maxDiscountAmount);
    if (hasMaxDiscount && (!Number.isSafeInteger(maxDiscountAmount) || maxDiscountAmount < 1 || maxDiscountAmount > 1000000)) {
      return toast('Enter a whole PKR maximum discount from 1 to 1,000,000.', 'bad');
    }
    if (hasBillLimit && (!Number.isSafeInteger(minBillAmount) || minBillAmount < 1 || minBillAmount > 1000000)) {
      return toast('Enter a whole PKR minimum bill from 1 to 1,000,000.', 'bad');
    }
    const value = Number(form.benefitValue);
    const item = form.benefitItem.trim();
    const benefit = form.benefitKind ? { kind: form.benefitKind,
      ...(valueKinds.includes(form.benefitKind) ? { value } : {}),
      ...(itemKinds.includes(form.benefitKind) ? { item } : {}),
      ...(form.benefitKind === 'bogo' ? { buyQty: Number(form.buyQty), getQty: Number(form.getQty) } : {}),
      ...(hasMaxDiscount ? { maxDiscountAmount } : {}),
      ...(hasBillLimit ? { minBillAmount } : form.benefitKind === 'percent' && form.legacyMaxBillAmount != null ? { maxBillAmount: form.legacyMaxBillAmount } : {}),
    } : null;
    if (benefit && ((itemKinds.includes(benefit.kind) && !item) ||
        (valueKinds.includes(benefit.kind) && (!Number.isSafeInteger(value) || value < 1 || value > (benefit.kind === 'percent' ? 100 : 1000000))))) {
      return toast('Enter a valid benefit before saving.', 'bad');
    }

    const brandTerms = [];
    if (form.brandScope === 'selected' && form.brands.length >= 2) {
      for (const brand of form.brands) {
        const row = form.brandTerms[brand];
        if (!row) continue;
        const { percentage, minimum, maximum, stock, limit, terms } = row;
        const has = value => value !== '' && value != null;
        const numbers = [[percentage, 1, 100], [minimum, 1, 1000000], [maximum, 1, 1000000], [stock, 0, 1000000], [limit, 1, 1000000]];
        if (numbers.some(([value, min, max]) => has(value) && (!Number.isSafeInteger(Number(value)) || Number(value) < min || Number(value) > max))) {
          return toast('Check the whole-number amounts in the brand settings.', 'bad');
        }
        if (!has(percentage) && (has(minimum) || has(maximum))) {
          return toast('Enter a brand percentage to set its own order minimum or discount cap.', 'bad');
        }
        if (![percentage, stock, limit, terms?.trim()].some(has)) continue;
        brandTerms.push({
          brand, ...(has(stock) ? { stock: Number(stock) } : {}),
          ...(form.redemptionMode === 'per_brand' && has(limit) ? { perUserLimit: Number(limit) } : {}),
          ...(terms?.trim() ? { terms: terms.trim() } : {}),
          ...(has(percentage) ? { benefit: { kind: 'percent', value: Number(percentage),
            ...(has(minimum) ? { minBillAmount: Number(minimum) } : {}),
            ...(has(maximum) ? { maxDiscountAmount: Number(maximum) } : {}),
          } } : {}),
        });
      }
    }

    let voucher;
    if (form.voucherType) {
      if (form.brands.length !== 1 || !benefit) return toast('Choose one brand and a voucher offer.', 'bad');
      const totalStock = Number(form.voucher.totalStock);
      const universityStock = Object.entries(form.voucher.universityStock).map(([university, stock]) => ({ university, stock: Number(stock) }));
      if (!Number.isSafeInteger(totalStock) || totalStock < 1) return toast('Enter a positive total voucher stock.', 'bad');
      if (universityStock.length && (universityStock.some(row => !Number.isSafeInteger(row.stock) || row.stock < 1) ||
          universityStock.reduce((sum, row) => sum + row.stock, 0) !== totalStock)) {
        return toast('University allocations must be positive and add up to total stock.', 'bad');
      }
      voucher = { ...form.voucher, validHours: form.voucher.validHours ? Number(form.voucher.validHours) : undefined,
        regularDiscountPercent: ['percent', 'amount'].includes(form.benefitKind) && form.voucher.regularDiscountPercent
          ? Number(form.voucher.regularDiscountPercent) : undefined,
        weeklyCap: form.voucher.weeklyCap ? Number(form.voucher.weeklyCap) : undefined,
        genderStock: Object.entries(form.voucher.genderStock).filter(([, stock]) => stock !== '').map(([gender, stock]) => ({ gender, stock: Number(stock) })),
        branchStock: Object.entries(form.voucher.branchStock).filter(([branch, stock]) => stock !== '' && form.voucher.branchIds.includes(branch))
          .map(([branch, stock]) => ({ branch, stock: Number(stock) })), eligibleItems: form.voucher.eligibleItems.split(/\r?\n/).map(item => item.trim()).filter(Boolean),
        excludedItems: form.voucher.excludedItems.split(/\r?\n/).map(item => item.trim()).filter(Boolean), ...(!editing ? { version: 2 } : {}), totalStock, universityStock,
        claimStartsAt: fromPakistanInput(form.voucher.claimStartsAt), claimEndsAt: fromPakistanInput(form.voucher.claimEndsAt),
        hardEndsAt: fromPakistanInput(form.voucher.hardEndsAt), blackoutDates: form.voucher.blackoutDates.split(',').map(value => value.trim()).filter(Boolean),
        minimumOrder: form.benefitKind === 'percent' || !form.voucher.minimumOrder ? undefined : Number(form.voucher.minimumOrder),
        dailyCap: form.voucher.dailyCap === '' || form.voucher.dailyCap == null ? undefined : Number(form.voucher.dailyCap) };
    }

    const payload = {
      title: form.title.trim(),
      description: form.description || '',
      image: form.image.trim(),
      costPoints,
      claimMode: qrVoucher ? 'free' : form.claimMode,
      benefit,
      audience,
      stock: form.stock === '' ? null : Number(form.stock),
      perUserLimit: form.redemptionMode === 'per_brand' ? 1 : form.perUserUnlimited ? null : perUserLimit,
      redemptionMode: form.redemptionMode,
      brandTerms,
      ...(voucher ? { voucher } : {}),
      validDays: Number(form.validDays || 30),
      redeemMethods: METHOD_CHOICES[form.redeemChoice],
      active: !!form.active,
      brands: form.brandScope === 'selected' ? form.brands : [],
    };

    if (editing && payload.stock === (editing.stock ?? null)) delete payload.stock;
    setSaving(true);
    try {
      if (imageFile) payload.image = await uploadImage(imageFile);
      if (editing) {
        await engagementApi.updateReward(editing._id, payload);
        // an older reward with no brands stays platform-wide: say so (feat/brand-privacy)
        toast(payload.brands.length ? 'Reward saved.' : 'Reward saved. This is a platform-wide reward: any partner brand can accept its codes.', 'ok');
      } else {
        await engagementApi.createReward(payload);
        toast(payload.active ? 'Reward created. Notifications are queued.' : 'Draft saved. Students will be notified when you activate it.', 'ok');
      }
      setOpen(false);
      load();
    } catch (e) {
      toast(e?.response?.data?.message || 'Could not save the reward.', 'bad');
    } finally {
      setSaving(false);
    }
  };

  // ─── Actions ──────────────────────────────────────────
  const toggle = async (r) => {
    setBusyId(r._id);
    try {
      await engagementApi.toggleReward(r._id, !r.active);
      load();
    } catch (e) {
      toast(e?.response?.data?.message || 'Could not change the reward.', 'bad');
    } finally {
      setBusyId(null);
    }
  };

  const remove = async (r) => {
    if (!(await confirmDialog(`Delete "${r.title}"? This cannot be undone.`))) return;
    setBusyId(r._id);
    try {
      await engagementApi.deleteReward(r._id);
      load();
    } catch (e) {
      const data = e?.response?.data;
      // students still hold active codes: deleting is blocked, pausing keeps their codes working
      if (data?.code === 'REWARD_HAS_ACTIVE_CODES') {
        if (r.active && await confirmDialog(data.message, { title: "this reward can't be deleted", confirmLabel: 'pause it', cancelLabel: 'keep it active', danger: false })) {
          try {
            await engagementApi.toggleReward(r._id, false);
            toast('Paused. No new claims; students keep their codes.', 'ok');
            load();
          } catch (err) {
            toast(err?.response?.data?.message || 'Could not pause the reward.', 'bad');
          }
        } else if (!r.active) toast(data.message, 'bad');
      } else toast(data?.message || 'Could not delete the reward.', 'bad');
    } finally {
      setBusyId(null);
    }
  };

  const viewRedemptions = async (r) => {
    setDrawerReward(r);
    setRedemptions([]);
    setRedemptionsError('');
    setRedemptionsLoading(true);
    try {
      const res = await engagementApi.rewardRedemptions(r._id);
      setRedemptions(Array.isArray(res?.items) ? res.items : []);
    } catch (e) {
      // say it failed instead of "no redemptions yet" (feat/rewards-forms)
      setRedemptions([]);
      setRedemptionsError(e?.response?.data?.message || 'Could not load the redemptions.');
    } finally {
      setRedemptionsLoading(false);
    }
  };

  const cancelRedemption = async (id) => {
    if (!(await confirmDialog('Cancel this redemption and refund points?'))) return;
    try {
      await engagementApi.cancelRedemption(id);
      if (drawerReward) viewRedemptions(drawerReward);
      load();
    } catch (e) {
      toast(e?.response?.data?.message || 'failed');
    }
  };

  // ─── Helpers ──────────────────────────────────────────
  const brandOptions = brands.map(brand => ({
    value: brand._id, label: brand.name, hint: [brand.category, brand.city].filter(Boolean).join(' / '),
  }));
  for (const id of form.brands) {
    if (!brandOptions.some(option => option.value === id)) brandOptions.push({ value: id, label: 'Previously selected brand' });
  }

  if (loading) return <div className="tdcp k-page"><PageLoading label="loading rewards…" /></div>;

  return (
    <div className="tdcp k-page" data-screen="rewards">
      <PageHeader
        title="rewards"
        sub="Create free or points rewards for all students or a targeted audience."
        actions={<Button icon="plus" onClick={openCreate}>new reward</Button>}
      />

      <div className="k-stats">
        <StatCard label="total rewards" value={stats.total} icon="gift" tone="sand" />
        <StatCard label="active" value={stats.active} icon="checkCircle" tone="yellow" />
        <StatCard label="brand-locked" value={stats.brandLocked} icon="store" tone="purple" />
        <StatCard label="redeemed" value={stats.totalRedeemed} icon="ticket" tone="yellow" />
      </div>

      {rewards.length === 0 ? (
        <div className="k-card">
          <EmptyState icon="gift" tone="yellow" title="no rewards yet." text="create your first one: students will love it." action={<Button icon="plus" onClick={openCreate}>create reward</Button>} />
        </div>
      ) : (
        <div className="k-grid">
          {rewards.map((r) => (
            <RewardCard
              key={r._id}
              reward={r}
              busy={busyId === r._id}
              onEdit={() => openEdit(r)}
              onToggle={() => toggle(r)}
              onDelete={() => remove(r)}
              onViewRedemptions={() => viewRedemptions(r)}
            />
          ))}
        </div>
      )}

      {/* create / edit */}
      <Modal
        open={open}
        onClose={() => { if (!saving) setOpen(false); }}
        icon={editing ? 'edit' : 'plus'}
        tone="yellow"
        title={editing ? 'edit reward' : 'create reward'}
        footer={<>
          <Button variant="secondary" disabled={saving} onClick={() => setOpen(false)}>cancel</Button>
          <Button onClick={save} loading={saving} disabled={saving}>{editing ? 'save changes' : 'create reward'}</Button>
        </>}
      >
        <StepCard n={1} title="basics" id="rw-step-basics" done={!!form.title.trim() && !!form.rewardType && !!form.redeemChoice && (form.brandScope === 'all' || form.brands.length > 0)}>
        <Field label="title" htmlFor="rw-title">
          <Input id="rw-title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="e.g. 20% off at foo cafe" />
        </Field>

        <Field label={form.voucherType ? "Additional voucher terms" : "Description"} htmlFor="rw-desc">
          <Textarea id="rw-desc" rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="short line about the perk" />
        </Field>
        <Field label="Reward type" htmlFor="rw-reward-type"
          hint={editing ? 'Set when the reward was created.' : 'Brand voucher: one brand, with voucher rules (stock, branches, days), free to claim. Reward campaign: one or more brands, claimed with points or free.'}>
          <Select id="rw-reward-type" value={form.rewardType} disabled={!!editing}
            onChange={event => {
              const rewardType = event.target.value;
              const voucherType = rewardType === 'voucher';
              setForm({ ...form, rewardType, voucherType, brandScope: voucherType ? 'selected' : form.brandScope,
                brands: voucherType ? form.brands.slice(0, 1) : form.brands, redemptionMode: 'shared', claimMode: voucherType ? 'free' : form.claimMode, validDays: voucherType ? 7 : 30 });
            }}>
            {!editing && <option value="">Choose the reward type</option>}
            <option value="voucher">Brand voucher</option>
            <option value="campaign">Reward campaign</option>
          </Select>
        </Field>
        <Field label="Redeems by" htmlFor="rw-redeem-method"
          hint={editing ? 'You can add a way to redeem; one that students\' codes use can\'t be removed.' : 'QR at counter: the student scans the brand\'s counter QR. Promo code: the brand types the student\'s code. Both: either way, used once.'}>
          <Select id="rw-redeem-method" value={form.redeemChoice}
            onChange={event => setForm({ ...form, redeemChoice: event.target.value })}>
            {!editing && <option value="">Choose how students redeem</option>}
            {Object.keys(METHOD_CHOICES)
              // editing: only the current methods or more (add-only)
              .filter(choice => !editing || redeemMethodsOf(editing).every(m => METHOD_CHOICES[choice].includes(m)))
              .map(choice => <option key={choice} value={choice}>{choice === 'both' ? 'Both (QR at counter or promo code)' : REDEEM_LABELS[choice]}</option>)}
          </Select>
        </Field>
        <section className="rw-audience" aria-labelledby="rw-brands-title">
          <div className="rw-audience-heading">
            <Ico kind="store" tone="purple" size={32} />
            <h3 id="rw-brands-title">Where the code works</h3>
          </div>
          <Field label="Brand access" htmlFor="rw-brand-scope"
            hint={editingPlatformWide && form.brandScope === 'all' ? 'Platform-wide reward: any partner brand can accept its codes. New rewards must name their brands.' : 'Pick the brands that accept this reward.'}>
            <Select id="rw-brand-scope" value={form.brandScope}
              disabled={form.voucherType || (editing && form.redemptionMode === 'per_brand')}
              onChange={event => setForm({ ...form, brandScope: event.target.value, redemptionMode: 'shared' })}>
              {editingPlatformWide && <option value="all">All brands (platform-wide, existing reward)</option>}
              <option value="selected">Selected brands</option>
            </Select>
          </Field>
          {form.voucherType ? (
            <Field label="Partner brand" htmlFor="rw-voucher-brand">
              <Dropdown id="rw-voucher-brand" searchable disabled={!!editing} value={voucherBrand || ''} options={brandOptions}
                onChange={brand => setForm({ ...form, brands: brand ? [brand] : [], voucher: { ...form.voucher, branchIds: [] } })} />
            </Field>
          ) : form.brandScope === 'selected' ? (
            <Field label="Eligible brands" htmlFor="rw-brands" hint="Select the brands that can accept this reward.">
              <Dropdown id="rw-brands" multiple searchable placeholder="Search and select brands"
                value={form.brands} options={brandOptions} onChange={brands => setForm({ ...form, brands })} />
            </Field>
          ) : <p className="k-hint">Any brand can verify and accept this code.</p>}
        </section>
        <section className="rw-audience" aria-labelledby="rw-image-title">
          <div className="rw-audience-heading">
            <Ico kind="image" tone="purple" size={32} />
            <h3 id="rw-image-title">Reward image</h3>
          </div>
          <FileUpload accept={IMAGE_TYPES.join(',')} label="Upload image" hint="JPG, PNG, WebP or GIF, up to 5 MB" file={imageFile} onChange={selectImage} disabled={saving} />
          {imageError && <p className="k-hint" role="alert">{imageError}</p>}
          {imageFile && <Button size="sm" variant="secondary" disabled={saving} onClick={() => setImageFile(null)}>Clear selected image</Button>}
          {!imageFile && form.image && <>
            <img className="rw-img" src={form.image} alt="Reward preview" />
            <Button size="sm" variant="secondary" disabled={saving} onClick={() => setForm({ ...form, image: '' })}>Remove image</Button>
          </>}
        </section>
        </StepCard>
        <StepCard n={2} title="benefit & cost" id="rw-step-benefit" done={form.voucherType || form.claimMode === 'free' || Number(form.costPoints) > 0}>
        <section className="rw-audience" aria-labelledby="rw-benefit-title">
          <div className="rw-audience-heading"><Ico kind="gift" tone="yellow" size={32} /><h3 id="rw-benefit-title">Benefit and claim cost</h3></div>
          <div className="rw-two">
            <Field label="Reward benefit" htmlFor="rw-benefit">
              <Select id="rw-benefit" value={form.benefitKind} onChange={e => setForm({ ...form, benefitKind: e.target.value, benefitValue: '', benefitItem: '', minBillAmount: '', maxDiscountAmount: '', legacyMaxBillAmount: null })}>
                <option value="">Perk (written in the description)</option><option value="percent">Percentage discount</option>
                <option value="amount">Fixed PKR discount</option><option value="item">Free item</option>
                {form.voucherType && (!editing || editing.voucher?.version === 2) && <>
                  <option value="bogo">Buy X, get Y free</option><option value="combo">Combo price</option>
                  <option value="upgrade">Upgrade</option><option value="entry">Free entry or ticket</option>
                  <option value="cashback">Crew Points cashback</option><option value="custom">Custom benefit</option>
                </>}
              </Select>
            </Field>
            {itemKinds.includes(form.benefitKind) && (
              <Field label="Item, package or benefit name" htmlFor="rw-item"><Input id="rw-item" maxLength={120} value={form.benefitItem} onChange={e => setForm({ ...form, benefitItem: e.target.value })} /></Field>
            )}
            {valueKinds.includes(form.benefitKind) && (
              <Field label={{ percent: 'Percentage off', amount: 'PKR off', combo: 'Combo price (PKR)', cashback: 'Crew Points awarded' }[form.benefitKind]} htmlFor="rw-value">
                <Input id="rw-value" type="number" min={1} max={form.benefitKind === 'percent' ? 100 : 1000000}
                  value={form.benefitValue} onChange={e => setForm({ ...form, benefitValue: e.target.value })} />
              </Field>
            )}
            {form.benefitKind === 'percent' && (
              <Field label="Minimum order (PKR)" htmlFor="rw-min-bill"
                hint={form.legacyMaxBillAmount != null ? "Enter a minimum to replace the existing maximum bill limit." : "Optional. The discount applies to the full bill once it reaches this amount."}>
                <Input id="rw-min-bill" type="number" min={1} max={1000000} step={1} placeholder="No minimum"
                  value={form.minBillAmount} onChange={e => setForm({ ...form, minBillAmount: e.target.value })} />
                {!!form.minBillAmount && Number(form.benefitValue) > 0 && (
                  <span className="k-hint">Discount at the minimum bill: PKR {Math.min(Number(form.minBillAmount) * Number(form.benefitValue) / 100, Number(form.maxDiscountAmount) || Infinity).toLocaleString('en-PK', { maximumFractionDigits: 2 })}</span>
                )}
              </Field>
            )}
            {form.voucherType && form.benefitKind !== 'percent' && (
              <Field label="Minimum order (PKR)" htmlFor="rw-voucher-minimum">
                <Input id="rw-voucher-minimum" type="number" min={1} value={form.voucher.minimumOrder ?? ''} onChange={event => setVoucher('minimumOrder', event.target.value)} />
              </Field>
            )}
            {form.benefitKind === 'bogo' && <>
              <Field label="Buy quantity" htmlFor="rw-buy-qty"><Input id="rw-buy-qty" type="number" min={1} max={50} value={form.buyQty} onChange={e => setForm({ ...form, buyQty: e.target.value })} /></Field>
              <Field label="Free quantity" htmlFor="rw-get-qty"><Input id="rw-get-qty" type="number" min={1} max={50} value={form.getQty} onChange={e => setForm({ ...form, getQty: e.target.value })} /></Field>
            </>}
            {cappedKinds.includes(form.benefitKind) && (
              <Field label="Maximum discount (PKR)"  htmlFor="rw-max-discount"
                hint="Optional. Caps how much the student saves per redemption.">
                <Input id="rw-max-discount" type="number" min={1} max={1000000} step={1} placeholder={form.voucherType ? "Default PKR 1,000" : "No maximum"}
                  value={form.maxDiscountAmount} onChange={e => setForm({ ...form, maxDiscountAmount: e.target.value })} />
              </Field>
            )}
            <Field label="Claim cost" htmlFor="rw-claim">
              <Select id="rw-claim" value={form.voucherType && (!editing || editing.voucher?.version === 2) ? "free" : form.claimMode} disabled={form.voucherType && (!editing || editing.voucher?.version === 2)} onChange={e => setForm({ ...form, claimMode: e.target.value })}>
                <option value="points">Crew Points</option><option value="free">Free to claim</option>
              </Select>
            </Field>
            {form.claimMode === 'points' && !(form.voucherType && (!editing || editing.voucher?.version === 2)) && (
              <Field label="Points cost" htmlFor="rw-cost">
                <Input id="rw-cost" type="number" min={1} step={1} value={form.costPoints} onChange={e => setForm({ ...form, costPoints: e.target.value })} />
              </Field>
            )}
          </div>
        </section>
        </StepCard>
        <StepCard n={3} title="stock & limits" id="rw-step-stock" done={true}>
          {form.voucherType && (
            <div className="rw-two">
              <Field label="Total voucher stock" htmlFor="rw-voucher-stock" hint={editing ? `${editing.stats?.stockLeft ?? 0} vouchers currently left` : undefined}>
                <Input id="rw-voucher-stock" type="number" min={1} value={form.voucher.totalStock} onChange={event => setVoucher('totalStock', event.target.value)} />
              </Field>
              <Field label="Daily claim cap" htmlFor="rw-voucher-cap" hint="Optional. Resets at midnight Pakistan time.">
                <Input id="rw-voucher-cap" type="number" min={1} value={form.voucher.dailyCap ?? ''} onChange={event => setVoucher('dailyCap', event.target.value)} />
              </Field>
            </div>
          )}
        <div className="rw-two">
          {!form.voucherType && <Field label="remaining stock (empty = ∞)" htmlFor="rw-stock">
            <Input id="rw-stock" type="number" value={form.stock} onChange={(e) => setForm({ ...form, stock: e.target.value })} />
          </Field>}
          <Field label="per-user limit" htmlFor="rw-limit" hint={form.redemptionMode === 'per_brand' ? 'One use at each selected brand.' : 'At least 1.'}>
            <Input id="rw-limit" type="number" min={1} step={1} disabled={form.redemptionMode === 'per_brand' || form.perUserUnlimited}
              value={form.redemptionMode === 'per_brand' ? 1 : form.perUserLimit} onChange={(e) => setForm({ ...form, perUserLimit: e.target.value })} />
            {form.redemptionMode !== 'per_brand' && (
              <Checkbox checked={form.perUserUnlimited} onChange={(e) => setForm({ ...form, perUserUnlimited: e.target.checked })} label="unlimited per student" />
            )}
          </Field>
          {form.voucherType && (!editing || editing.voucher?.version === 2) && (
            <Field label="Validity in hours after claim" htmlFor="rw-valid-hours" hint="Optional. Enter 6 for a six-hour voucher. Leave blank to use days.">
              <Input id="rw-valid-hours" type="number" min={1} max={8760} step={1} value={form.voucher.validHours ?? ''}
                onChange={event => setVoucher('validHours', event.target.value)} />
            </Field>
          )}
          {(!form.voucherType || !form.voucher.validHours) && <Field label="Days until code expires after claim" htmlFor="rw-days">
            <Input id="rw-days" type="number" value={form.validDays} onChange={(e) => setForm({ ...form, validDays: e.target.value })} />
          </Field>}
        </div>
        </StepCard>
        <details className="pc-more" data-testid="rw-advanced">
          <summary>Advanced: audience, per-brand terms and voucher rules</summary>
        <section className="rw-audience" aria-labelledby="rw-audience-title">
          <div className="rw-audience-heading">
            <Ico kind="users" tone="yellow" size={32} />
            <h3 id="rw-audience-title">Reward audience</h3>
          </div>
          <Field label="Who can see and redeem this reward?" htmlFor="rw-audience">
            <Select id="rw-audience" value={form.audience} onChange={(e) => {
              setForm({ ...form, audience: e.target.value });
              changeStudentQuery('');
            }}>
              <option value="all">All students</option>
              <option value="targeted">Selected students, universities, cities or gender</option>
            </Select>
          </Field>
          {form.audience === 'targeted' && (
            <>
              <p className="k-hint">Choose any number within each filter. Students must match every filter you fill in.</p>
              <Field label="Find students" hint="Search by name, email, roll number or account ID." htmlFor="rw-student-search">
                <Input id="rw-student-search" type="search" value={studentQuery} onChange={(e) => changeStudentQuery(e.target.value)} />
              </Field>
              <div className="rw-audience-chips">
                {form.students.map(student => (
                  <Button key={studentId(student)} size="sm" variant="secondary" icon="close"
                    onClick={() => setForm({ ...form, students: form.students.filter(item => studentId(item) !== studentId(student)) })}>
                    {studentLabel(student)}
                  </Button>
                ))}
              </div>
              {studentSearchStatus && <p className="k-hint" role="status">{studentSearchStatus}</p>}
              {studentMatches.length > 0 && (
                <ul className="rw-student-options" aria-label="Matching students">
                  {studentMatches.map((student) => (
                    <li key={student._id}>
                      <button type="button" disabled={form.students.some(item => studentId(item) === student._id)} onClick={() => {
                        setForm({ ...form, students: [...form.students, student] });
                        changeStudentQuery('');
                      }}>{studentLabel(student)}</button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="rw-two">
                <AudiencePicker label="Universities" selected={form.universities}
                  options={audienceOptions.universities.map(u => ({ value: u._id, label: u.name, hint: u.city }))}
                  onChange={universities => setForm({ ...form, universities })} />
                <AudiencePicker label="Cities" selected={form.cities}
                  options={audienceOptions.cities.map(city => ({ value: city, label: cityName(city) }))}
                  onChange={cities => setForm({ ...form, cities })} />
              </div>
              {<AudiencePicker label="Gender" selected={form.genders}
                options={['Male', 'Female'].map(gender => ({ value: gender, label: gender }))}
                onChange={genders => setForm({ ...form, genders })} />}
              {audienceError && <p className="k-hint" role="alert">{audienceError}</p>}
            </>
          )}
          <div className="k-row">
            <Button size="sm" variant="secondary" disabled={missingTarget} loading={previewLoading} onClick={previewAudience}>Check eligible students</Button>
            {preview?.key === audienceKey && <span role="status">{preview.count.toLocaleString()} eligible students</span>}
          </div>
        </section>
          {form.brandScope === 'selected' && form.brands.length >= 2 && <section className="rw-audience" aria-label="Terms by brand">
          {form.brandScope === 'selected' && form.brands.length >= 2 && (
            <Field label="Redemption across brands" htmlFor="rw-redemption-mode"
              hint={editing ? 'The redemption mode was set when this reward was created.' : 'In per-brand mode, each claim issues a code for one brand and uses one stock unit and the listed points, if any.'}>
              <Select id="rw-redemption-mode" value={form.redemptionMode} disabled={!!editing}
                onChange={event => setForm({ ...form, redemptionMode: event.target.value })}>
                <option value="shared">Shared limit across selected brands</option>
                <option value="per_brand">One use at each selected brand</option>
              </Select>
            </Field>
          )}
          {form.brandScope === 'selected' && form.brands.length >= 2 && (
            <div className="rw-brand-settings">
              <h4>Terms and stock by brand</h4>
              <p className="k-hint">Leave the percentage blank to use the campaign discount. With a brand percentage, its order minimum and maximum discount are optional. Blank stock adds no brand cap.</p>
              {form.brands.map((id, index) => {
                const row = form.brandTerms[id] || {};
                const name = brandOptions.find(option => option.value === id)?.label || 'Selected brand';
                const setValue = (key, value) => setForm(previous => ({
                  ...previous, brandTerms: { ...previous.brandTerms, [id]: { ...previous.brandTerms[id], [key]: value } },
                }));
                const fields = [
                  ['percentage', 'Discount (%)', 1, 100],
                  ['minimum', 'Minimum order (PKR)', 1, 1000000],
                  ['maximum', 'Maximum discount (PKR)', 1, 1000000],
                  ['stock', 'Total brand stock', 0, 1000000],
                  ...(form.redemptionMode === 'per_brand' ? [['limit', 'Uses per student', 1, 1000000]] : []),
                ];
                return (
                  <fieldset className="rw-brand-row" key={id}>
                    <legend>{name}</legend>
                    <div className="rw-two">
                      {fields.map(([key, label, min, max]) => (
                        <Field key={key} label={label} htmlFor={`rw-brand-${index}-${key}`}>
                          <Input id={`rw-brand-${index}-${key}`} type="number" min={min} max={max} step={1}
                            value={row[key] ?? ''} onChange={event => setValue(key, event.target.value)} />
                        </Field>
                      ))}
                    </div>
                    <Field label="Additional terms" htmlFor={`rw-brand-${index}-terms`} hint="Displayed to students and the verifying brand. For example, dine-in only.">
                      <Input id={`rw-brand-${index}-terms`} maxLength={500} value={row.terms ?? ''} onChange={event => setValue('terms', event.target.value)} />
                    </Field>
                  </fieldset>
                );
              })}
            </div>
          )}
          </section>}
          {form.voucherType && (
            <section className="rw-audience" aria-labelledby="rw-voucher-rules">
              <h3 id="rw-voucher-rules">Voucher rules</h3>
            <p className="k-hint">Optional. If you split stock by university, allocations must add up to total stock and only students at those universities can claim.</p>
            <AudiencePicker label="University allocations" selected={Object.keys(form.voucher.universityStock)}
              options={audienceOptions.universities.map(item => ({ value: item._id, label: item.name }))}
              onChange={ids => setVoucher('universityStock', Object.fromEntries(ids.map(id => [id, form.voucher.universityStock[id] ?? ''])))} />
            {Object.entries(form.voucher.universityStock).map(([id, stock], index) => (
              <Field key={id} label={audienceOptions.universities.find(item => item._id === id)?.name || 'University allocation'} htmlFor={`rw-voucher-university-${index}`}>
                <Input id={`rw-voucher-university-${index}`} type="number" min={1} value={stock}
                  onChange={event => setVoucher('universityStock', { ...form.voucher.universityStock, [id]: event.target.value })} />
              </Field>
            ))}
            {(!editing || editing.voucher?.version === 2) && (
              <div className="rw-two">
                <Field label="Eligible items or categories" htmlFor="rw-voucher-eligible" hint="One item or category per line. Leave blank for the whole bill.">
                  <Textarea id="rw-voucher-eligible" value={form.voucher.eligibleItems} onChange={event => setVoucher('eligibleItems', event.target.value)} />
                </Field>
                <Field label="Excluded items or categories" htmlFor="rw-voucher-excluded" hint="One item or category per line.">
                  <Textarea id="rw-voucher-excluded" value={form.voucher.excludedItems} onChange={event => setVoucher('excludedItems', event.target.value)} />
                </Field>
              </div>
            )}
            {(!editing || editing.voucher?.version === 2) && ['percent', 'amount'].includes(form.benefitKind) && (
              <Field label="Allowed regular counter discount (%)" htmlFor="rw-regular-discount"
                hint="Optional. Enter the agreed regular discount for this brand. Staff can apply both in one QR confirmation.">
                <Input id="rw-regular-discount" type="number" min={1} max={100} step={1} value={form.voucher.regularDiscountPercent ?? ''}
                  onChange={event => setVoucher('regularDiscountPercent', event.target.value)} />
              </Field>
            )}
            <Field label="Valid branches" htmlFor="rw-voucher-branches" hint="Leave blank to accept at any branch of this brand.">
              <Dropdown id="rw-voucher-branches" multiple searchable value={form.voucher.branchIds} onChange={ids => setVoucher('branchIds', ids)}
                options={(audienceOptions.branches || []).map(branch => ({ value: branch._id, label: branch.name }))} />
            </Field>
            {(!editing || editing.voucher?.version === 2) && (
              <div className="rw-two">
                <Field label="Weekly stock cap" htmlFor="rw-week-cap" hint="Optional. Resets Monday in Pakistan.">
                  <Input id="rw-week-cap" type="number" min={1} value={form.voucher.weeklyCap ?? ''} onChange={e => setVoucher('weeklyCap', e.target.value)} />
                </Field>
                {['Female', 'Male'].map(gender => (
                  <Field key={gender} label={`${gender} stock allocation`} htmlFor={`rw-gender-${gender}`}>
                    <Input id={`rw-gender-${gender}`} type="number" min={1} value={form.voucher.genderStock[gender] ?? ''}
                      onChange={e => setVoucher('genderStock', { ...form.voucher.genderStock, [gender]: e.target.value })} />
                  </Field>
                ))}
                {form.voucher.branchIds.map((branch, index) => (
                  <Field key={branch} label={`Stock at ${(audienceOptions.branches || []).find(item => item._id === branch)?.name || 'selected branch'}`} htmlFor={`rw-stock-branch-${index}`}>
                    <Input id={`rw-stock-branch-${index}`} type="number" min={1} value={form.voucher.branchStock[branch] ?? ''}
                      onChange={e => setVoucher('branchStock', { ...form.voucher.branchStock, [branch]: e.target.value })} />
                  </Field>
                ))}
                <p className="k-hint">Leave allocations blank to share stock. Each allocation split must add up to total stock. Branch stock is consumed at redemption.</p>
              </div>
            )}
            <div className="rw-two">
              {[
                ['claimStartsAt', 'Claim window opens'],
                ['claimEndsAt', 'Claim window closes'],
                ['hardEndsAt', 'Final redemption deadline'],
              ].map(([key, label]) => (
                <Field key={key} label={label} htmlFor={`rw-voucher-${key}`} hint="Optional, Pakistan time">
                  <Input id={`rw-voucher-${key}`} type="datetime-local" value={form.voucher[key]} onChange={event => setVoucher(key, event.target.value)} />
                </Field>
              ))}
            </div>
            <Field label="Blackout dates" htmlFor="rw-voucher-blackout" hint="Optional dates separated by commas, in YYYY-MM-DD format.">
              <Input id="rw-voucher-blackout" value={form.voucher.blackoutDates} onChange={event => setVoucher('blackoutDates', event.target.value)} />
            </Field>
            <Field label="Valid redemption days" htmlFor="rw-voucher-weekdays" hint="Leave blank for every day.">
              <Dropdown id="rw-voucher-weekdays" multiple value={form.voucher.weekdays.map(String)}
                onChange={days => setVoucher('weekdays', days.map(Number))} options={WEEKDAYS.map((label, index) => ({ value: String(index), label }))} />
            </Field>
            <div className="rw-two">
              <Field label="From (Pakistan time)" htmlFor="rw-voucher-start"><Input id="rw-voucher-start" type="time" value={form.voucher.startTime || ''} onChange={event => setVoucher('startTime', event.target.value)} /></Field>
              <Field label="Until (Pakistan time)" htmlFor="rw-voucher-end"><Input id="rw-voucher-end" type="time" value={form.voucher.endTime || ''} onChange={event => setVoucher('endTime', event.target.value)} /></Field>
            </div>
            {(!editing || editing.voucher?.version === 2) && (
              <Checkbox checked={form.voucher.poolOnly} onChange={event => setVoucher('poolOnly', event.target.checked)}
                label="Use in campaign pools only" />
            )}
            {(!editing || editing.voucher?.version === 2) && (
              <Field label="Eligible order types" htmlFor="rw-voucher-order-mode" hint="Leave blank for any order type confirmed at the counter.">
                <Dropdown id="rw-voucher-order-mode" multiple value={form.voucher.orderModes} onChange={modes => setForm(previous => ({
                  ...previous, voucher: { ...previous.voucher, orderModes: modes, dineInOnly: modes.length === 1 && modes[0] === 'dine_in' },
                }))} options={[{ value: 'dine_in', label: 'Dine-in' }, { value: 'takeaway', label: 'Takeaway' }, { value: 'delivery', label: 'Delivery order handled at the counter' }]} />
              </Field>
            )}
            {editing && editing.voucher?.version !== 2 && <Checkbox checked={form.voucher.dineInOnly} onChange={event => setVoucher('dineInOnly', event.target.checked)} label="Dine-in only" />}
            <p className="k-hint">Use Verify Reward at the counter: the student scans your counter QR (QR at counter) or you type their code (promo code); both get the same review and confirm, and every rule above.</p>
            {audienceError && form.audience !== 'targeted' && <p className="k-hint" role="alert">{audienceError}</p>}
            </section>
          )}
        </details>
        <div data-testid="rw-warnings">
          {formWarnings.map(w => <div key={w.text} className={`k-note ${w.tone}`} role="note" data-tone={w.tone}>{w.text}</div>)}
        </div>
        {!editing && <p className="k-hint">{form.active
          ? (Object.values(audience).some(values => values.length) || (form.voucherType && Object.keys(form.voucher.universityStock).length) ? 'Only students matching the reward audience will be notified.' : 'All students will be notified.')
          : 'Students will be notified when you activate this reward.'}</p>}
        <Checkbox checked={form.active} onChange={(e) => setForm({ ...form, active: e.target.checked })} label={<b>{editing && editing.active ? "Active" : "Active (notifies students now)"}</b>} />
      </Modal>

      <VoucherCampaigns vouchers={rewards.filter(reward => reward.voucher?.version === 2 && reward.voucher?.poolOnly)} />

      {/* redemptions */}
      <Modal
        open={!!drawerReward}
        onClose={() => setDrawerReward(null)}
        size="lg"
        icon="ticket"
        tone="purple"
        title={drawerReward ? `redemptions · ${drawerReward.title}` : ''}
        footer={<Button variant="secondary" onClick={() => setDrawerReward(null)}>close</Button>}
      >
        {redemptionsLoading ? (
          <PageLoading label="loading redemptions…" minHeight={180} />
        ) : redemptionsError ? (
          <div className="k-note bad" role="alert">{redemptionsError} <Button size="sm" variant="secondary" onClick={() => viewRedemptions(drawerReward)}>try again</Button></div>
        ) : redemptions.length === 0 ? (
          <EmptyState icon="ticket" title="no redemptions yet." />
        ) : (
          <Table
            minWidth={700}
            rows={redemptions}
            columns={[
              { key: 'user', label: 'user', render: (rd) => <><b>{rd.user?.name || '–'}</b><div className="k-hint">{rd.user?.email || ''}</div></> },
              { key: 'code', label: 'code', render: (rd) => <code>{rd.code}</code> },
              { key: 'status', label: 'status', render: (rd) => <Pill tone={STATUS_TONE[rd.status] || 'sand'}>{rd.status}</Pill> },
              { key: 'redeemed', label: 'redeemed', render: (rd) => new Date(rd.createdAt).toLocaleDateString() },
              { key: 'expires', label: 'expires', render: (rd) => new Date(rd.expiresAt).toLocaleDateString() },
              {
                key: 'act',
                label: '',
                render: (rd) => rd.status === 'active' && (
                  <Button size="sm" variant="danger" onClick={() => cancelRedemption(rd._id)}>cancel + refund</Button>
                ),
              },
            ]}
          />
        )}
      </Modal>
    </div>
  );
}

// ─── Reward card ──────────────────────────────────────────────────────
const RewardCard = ({
  reward,
  busy,
  onEdit,
  onToggle,
  onDelete,
  onViewRedemptions,
}) => {
  const r = reward;
  const stockLeft = r.stats?.stockLeft;
  const redeemed = r.stats?.redeemed || 0;
  const activeR = r.stats?.active || 0;
  const usedR = r.stats?.used || 0;
  const expiredR = r.stats?.expired || 0;

  const eligibleBrands = Array.isArray(r.brands) ? r.brands : r.brand ? [r.brand] : [];
  const brandNames = eligibleBrands.map(brand => brand.brandName || brand.name || 'Brand');

  return (
    <article className="k-card rw-card">
      <div className="rw-top">
        {r.image ? <img src={r.image} alt="" className="rw-img" /> : <Ico kind="gift" tone="yellow" size={56} />}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="k-hint">{rewardRedeemsBy(r)}</div>
          <h3 className="rw-title" title={r.title}>{r.title}</h3>
          {!!r.description && <p className="rw-desc" title={r.description}>{r.description}</p>}
          {brandNames.length ? (
            <Pill tone="purple"><Ico kind="store" tone="plain" size={12} />{brandNames.length === 1 ? brandNames[0] : `${brandNames.length} brands`}</Pill>
          ) : (
            <Pill tone="sand"><Ico kind="globe" tone="plain" size={12} />platform-wide · any brand</Pill>
          )}
          <Pill tone={r.recipientStudent ? 'yellow' : 'blue'}>
            {r.recipientStudent ? studentLabel(r.recipientStudent) : Object.values(r.audience || {}).some(values => Array.isArray(values) && values.length) ? 'Targeted audience' : 'All students'}
          </Pill>
        </div>
      </div>

      <div className="k-row" style={{ gap: 6 }}>
        <Pill tone="ink"><Ico kind="star" tone="plain" size={12} />{r.claimMode === 'free' ? 'Free' : `${r.costPoints} pts`}</Pill>
        {r.benefit && <Pill tone="green">{benefitLabel(r.benefit)}</Pill>}
        {r.benefit?.maxDiscountAmount != null && <Pill tone="sand">Maximum discount PKR {r.benefit.maxDiscountAmount.toLocaleString()}</Pill>}
        {r.benefit?.minBillAmount != null && <Pill tone="sand">Minimum bill PKR {r.benefit.minBillAmount.toLocaleString()}</Pill>}
        {r.benefit?.maxBillAmount != null && <Pill tone="sand">Up to PKR {r.benefit.maxBillAmount.toLocaleString()} of the bill</Pill>}
        <Pill tone="sand">
          {stockLeft === null
            ? 'unlimited'
            : stockLeft > 0
            ? `${stockLeft} left`
            : 'sold out'}
        </Pill>
        <Pill tone="sand">{r.redemptionMode === 'per_brand' ? '1 use per brand' : r.perUserLimit === 0 ? 'no limit per student' : `limit ${r.perUserLimit}/user`}</Pill>
        {r.voucher && <Pill tone="sand">{r.stats?.stockLeft ?? 0} of {r.voucher.totalStock} vouchers left</Pill>}
        <Pill tone="sand">{r.voucher?.validHours ? `${r.voucher.validHours}h` : `${r.validDays}d`} valid</Pill>
        <Pill tone={r.active ? 'yellow' : 'sand'} dot>{r.active ? 'active' : 'inactive'}</Pill>
      </div>

      <div className="rw-stats">
        {[[redeemed, 'redeemed'], [activeR, 'active'], [usedR, 'used'], [expiredR, 'expired']].map(([v, l]) => (
          <div key={l}><b>{v}</b><span>{l}</span></div>
        ))}
      </div>

      <div className="k-row" style={{ gap: 6 }}>
        <Button size="sm" variant="secondary" icon="ticket" onClick={onViewRedemptions}>redemptions</Button>
        <Button size="sm" variant="secondary" icon="edit" onClick={onEdit}>edit</Button>
        <Button size="sm" variant="secondary" onClick={onToggle} disabled={busy}>{r.active ? 'deactivate' : 'activate'}</Button>
        <Button size="sm" variant="danger" icon="trash" onClick={onDelete} disabled={busy}>delete</Button>
      </div>
    </article>
  );
};
