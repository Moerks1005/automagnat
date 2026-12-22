import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Award,
  Check,
  CheckCircle2,
  Clock,
  Cog,
  FlaskConical,
  GitBranch,
  Hammer,
  Lock,
  Megaphone,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Tag,
  Wrench,
} from 'lucide-react';
import {
  EXTRA_FEATURES,
  EXTRA_FEATURE_MAP,
  MANUFACTURER_MAP,
  PAINT_FINISH_META,
  REGION_MAP,
  SKILLS,
  STATIC_DATASET,
  TECH_MAP,
  TUNING_FOCUS_META,
  VEHICLE_VISUAL_VARIANTS,
  getEraForYear,
} from '../../data/index';
import { computeRacHorsepower } from '../../engine/modules/rd';
import {
  ENGINE_LAYOUT_PROFILES,
  computeChassisEngineering,
  computeEngineEngineering,
  computeTransmissionEngineering,
} from '../../engine/modules/componentEngineering';
import {
  canUnlockSkill,
  computeCompanyCapabilities,
} from '../../engine/modules/skillsWorkforce';
import { isVehicleEquipmentTech } from '../../engine/modules/techApplication';
import {
  computePatentLicenseFeeUsd,
  getMissingPrerequisites,
} from '../../engine/modules/patents';
import type {
  PlayerCommand,
  StartComponentRdPayload,
  StartModelDesignPayload,
} from '../../engine/types/commands';
import type {
  EraThemeId,
  ImageAxis,
} from '../../engine/types/dataSchemas';
import type {
  BodyMaterial,
  ChassisSpec,
  ComponentType,
  EngineSpec,
  ExtraFeatureConfig,
  InteriorLevel,
  PaintFinish,
  TransmissionSpec,
  TuningFocus,
  VehicleAttributes,
  VehicleModel,
} from '../../engine/types/gameState';
import {
  resolveManufacturerName,
  resolveRegionName,
  resolveSupplierName,
} from '../../storage/namePackService';
import { useGameStore } from '../../store/useGameStore';
import {
  loadModelDraft,
  storeModelDraft,
  type ModelDraft,
} from '../../store/modelDraft';
import { useNamePackStore } from '../../store/useNamePackStore';
import { useUiStore, type RdSubTab } from '../../store/useUiStore';
import { simWorkerClient } from '../../worker/client';
import type { ComponentPreviewResult, VehiclePreviewResult } from '../../worker/protocol';
import { BottomSheet } from '../components/BottomSheet';
import {
  MediaReviewBadge,
  MediaReviewEstimateCard,
  MediaReviewRangeBadge,
} from '../components/MediaReviewCard';
import { RadarChart } from '../components/RadarChart';
import { SkillTreePanel } from '../components/SkillTreePanel';
import { TechTreeCanvas } from '../components/TechTreeCanvas';
import { EngineDrawing } from '../components/EngineDrawing';
import {
  EraCard,
  SegmentedTabs,
  SliderField,
  StatPill,
  TrafficBadge,
  formatCurrency,
  formatNumber,
} from '../components/UiPrimitives';
import { VehicleSilhouette } from '../components/VehicleSilhouette';

const COMPLIANCE_TAG_LABELS: Record<string, string> = {
  water_cooling: 'Wasserkühlung',
  ohv_engine: 'OHV-Ventile',
  ohc_engine: 'OHC-Nockenwelle',
  boxer_engine: 'Boxermotor',
  v_engine: 'V-Motor',
  electric_starter: 'E-Anlasser',
  electric_ignition: 'Elektr. Zündung',
  three_speed_gearbox: '3+-Gang-Getriebe',
  planetary_gearbox: 'Planetengetriebe',
  synchromesh: 'Synchrongetriebe',
  overdrive: 'Overdrive-Schnellgang',
  front_wheel_drive: 'Frontantrieb',
  steel_ladder_frame: 'Stahlrahmen',
  four_wheel_brakes: 'Vierradbremsen',
  hydraulic_brakes: 'Hydraulikbremsen',
  unibody: 'Selbsttragend',
  independent_suspension: 'Einzelradaufhängung',
  all_steel_body: 'Ganzstahl-Karosserie',
  electric_headlights: 'Elektr. Scheinwerfer',
  safety_glass: 'Sicherheitsglas',
  cord_tires: 'Cord-Reifen',
  balloon_tires: 'Ballonreifen',
  shaft_drive: 'Kardanwelle',
  rac_tax_optimized: 'Langhuber (spart Steuer)',
  mass_production: 'Fließband-Norm',
  high_compression: 'Hochverdichtung',
  front_bumpers: 'Stoßstangen',
  windshield_wipers: 'Scheibenwischer',
  modern_paint: 'Nitro-Lack',
  supercharger: 'Kompressor',
  streamline_aero: 'Stromlinie',
  modular_variants: 'Baukasten- & Variantenfertigung',
  euro7_aftertreatment: 'Euro-7',
  abs: 'ABS',
};

const STAT_LABELS: Record<string, string> = {
  performance: 'Leistung',
  comfort: 'Komfort',
  reliability: 'Zuverläss.',
  safety: 'Sicherheit',
  efficiency: 'Effizienz',
  style: 'Stil',
};

function formatStatLabel(key: string): string {
  return STAT_LABELS[key] ?? key;
}

function formatComplianceTag(tag: string): string {
  return COMPLIANCE_TAG_LABELS[tag] ?? tag;
}

const INTERIOR_OPTIONS: Array<{
  id: InteriorLevel;
  label: string;
  costHint: string;
}> = [
  { id: 'basic', label: 'Einfach', costHint: '+$25' },
  { id: 'standard', label: 'Standard', costHint: '+$65' },
  { id: 'comfort', label: 'Komfort', costHint: '+$145' },
  { id: 'luxury', label: 'Luxus', costHint: '+$310' },
];

const EMPTY_ATTRIBUTES: VehicleAttributes = {
  performance: 20,
  comfort: 20,
  reliability: 25,
  safety: 20,
  efficiency: 25,
  style: 20,
};

function resolveThemeId(year: number): EraThemeId {
  if (year >= 2020) return '2020s';
  if (year >= 1929) return '1930s';
  if (year >= 1914) return '1920s';
  return '1900s';
}

function getLatestQueuedBudgets(
  commands: PlayerCommand[],
  fallbackRd: number,
  fallbackMkt: number,
  fallbackFocus: ImageAxis
): { rdBudgetUsd: number; marketingBudgetUsd: number; marketingFocus: ImageAxis } {
  let rd = fallbackRd;
  let mkt = fallbackMkt;
  let focus = fallbackFocus;
  for (const cmd of commands) {
    if (cmd.type === 'setBudgets') {
      rd = cmd.payload.rdBudgetUsd;
      mkt = cmd.payload.marketingBudgetUsd;
      focus = cmd.payload.marketingFocus;
    }
  }
  return { rdBudgetUsd: rd, marketingBudgetUsd: mkt, marketingFocus: focus };
}

export const RdTab: React.FC = () => {
  const gameState = useGameStore((s) => s.gameState);
  const pendingCommands = useGameStore((s) => s.pendingCommands);
  const queueCommand = useGameStore((s) => s.queueCommand);

  const activePack = useNamePackStore((s) => s.activePack);
  const rdSubTab = useUiStore((s) => s.rdSubTab);
  const setRdSubTab = useUiStore((s) => s.setRdSubTab);
  const setActiveTab = useUiStore((s) => s.setActiveTab);

  // Component Designer Sheet State
  const [compSheetOpen, setCompSheetOpen] = useState(false);
  const [compType, setCompType] = useState<ComponentType>('engine');
  const [compName, setCompName] = useState('Pionier 2-Zyl. 1,4L');
  const [engineSpec, setEngineSpec] = useState<EngineSpec>({
    cylinders: 2,
    layout: 'inline',
    boreMm: 86,
    strokeMm: 115,
    displacementCc: 1336,
    valvetrain: 'sv',
    cooling: 'air',
    ignition: 'magneto',
    hasElectricStarter: false,
    hasHighCompression: false,
    hasSupercharger: false,
    powerFocus: 45,
    durabilityFocus: 60,
    costFocus: 50,
  });
  const [transSpec, setTransSpec] = useState<TransmissionSpec>({
    gears: 2,
    shiftType: 'sliding_mesh',
    ratioFocus: 50,
    torqueRatingNm: 150,
    driveType: 'chain',
  });
  const [chassisSpec, setChassisSpec] = useState<ChassisSpec>({
    frameType: 'wood_ladder',
    wheelbaseMm: 2350,
    trackWidthMm: 1320,
    suspensionType: 'leaf_solid',
    suspensionStiffness: 50,
    brakeType: 'rear_mechanical',
    ruggednessFocus: 55,
  });
  const [compPreview, setCompPreview] = useState<ComponentPreviewResult | null>(null);

  // Model, Variant & Facelift Configurator Sheet State
  const [modelSheetOpen, setModelSheetOpen] = useState(false);
  const [modelStep, setModelStep] = useState<1 | 2 | 3 | 4>(1);
  const [editingModel, setEditingModel] = useState<VehicleModel | null>(null);
  const [variantParentModel, setVariantParentModel] = useState<VehicleModel | null>(null);
  const [variantLabel, setVariantLabel] = useState('Sport');
  const [modelName, setModelName] = useState('Automagnat Typ A');
  const [bodyStyleId, setBodyStyleId] = useState('phaeton');
  const [selectedEngineId, setSelectedEngineId] = useState('');
  const [selectedTransId, setSelectedTransId] = useState('');
  const [selectedChassisId, setSelectedChassisId] = useState('');
  const [interiorLevel, setInteriorLevel] = useState<InteriorLevel>('standard');
  const [bodyMaterial, setBodyMaterial] = useState<BodyMaterial>('wood_steel');
  const [qaLevel, setQaLevel] = useState(1.0);
  const [cutCornersActive, setCutCornersActive] = useState(false);
  const [materialQuality, setMaterialQuality] = useState(50);
  const [workmanshipQuality, setWorkmanshipQuality] = useState(50);
  const [tuningFocus, setTuningFocus] = useState<TuningFocus>('balanced');
  const [paintFinish, setPaintFinish] = useState<PaintFinish>('standard_color');
  const [visualVariantIndex, setVisualVariantIndex] = useState<number>(1);
  const [extraFeatures, setExtraFeatures] = useState<ExtraFeatureConfig[]>([]);
  const [subsystemTechIds, setSubsystemTechIds] = useState<string[]>([]);
  const [supplierKitIds, setSupplierKitIds] = useState<string[]>([]);
  const [initialPriceUsd, setInitialPriceUsd] = useState(780);
  const [enabledRegionIds, setEnabledRegionIds] = useState<string[]>([]);
  const [modelPreview, setModelPreview] = useState<VehiclePreviewResult | null>(null);
  const openSalesSheet = useUiStore((s) => s.openSalesSheet);

  const [priceTouched, setPriceTouched] = useState(false);
  const currentSaveId = useGameStore((s) => s.currentSaveId);
  const [savedDraft, setSavedDraft] = useState<ModelDraft | null>(() =>
    loadModelDraft(useGameStore.getState().currentSaveId)
  );
  // The design as it was when the assistant opened: only real changes are worth keeping
  const draftBaselineRef = useRef<string | null>(null);

  useEffect(() => {
    if (!modelSheetOpen) {
      draftBaselineRef.current = null;
      return;
    }
    const design: ModelDraft['design'] = {
      name: modelName,
      bodyStyleId,
      engineId: selectedEngineId,
      transmissionId: selectedTransId,
      chassisId: selectedChassisId,
      interiorLevel,
      bodyMaterial,
      qaLevel,
      cutCornersActive,
      materialQuality,
      workmanshipQuality,
      tuningFocus,
      paintFinish,
      visualVariantIndex,
      extraFeatures,
      subsystemTechIds,
      supplierKitIds,
      // The suggested price follows the design and is no decision of the player
      initialPriceUsd: priceTouched ? initialPriceUsd : 0,
      enabledRegionIds,
    };
    const snapshot = JSON.stringify([design, variantLabel]);
    draftBaselineRef.current ??= snapshot;
    if (draftBaselineRef.current === snapshot) return;
    const draft: ModelDraft = {
      saveId: currentSaveId,
      editingModelId: editingModel?.id ?? null,
      variantParentId: variantParentModel?.id ?? null,
      variantLabel,
      step: modelStep,
      priceTouched,
      design,
    };
    storeModelDraft(draft);
    setSavedDraft(draft);
  }, [
    modelSheetOpen,
    modelStep,
    currentSaveId,
    editingModel,
    variantParentModel,
    variantLabel,
    priceTouched,
    modelName,
    bodyStyleId,
    selectedEngineId,
    selectedTransId,
    selectedChassisId,
    interiorLevel,
    bodyMaterial,
    qaLevel,
    cutCornersActive,
    materialQuality,
    workmanshipQuality,
    tuningFocus,
    paintFinish,
    visualVariantIndex,
    extraFeatures,
    subsystemTechIds,
    supplierKitIds,
    initialPriceUsd,
    enabledRegionIds,
  ]);

  // Until the player sets a price, suggest the one buyers consider fair
  useEffect(() => {
    const fairPriceUsd = modelPreview?.fairPriceUsd;
    if (modelSheetOpen && !priceTouched && fairPriceUsd) {
      setInitialPriceUsd(Math.round(fairPriceUsd / 10) * 10);
    }
  }, [modelSheetOpen, priceTouched, modelPreview?.fairPriceUsd]);

  // Suppliers Filter State
  const [supplierOnlyAvailable, setSupplierOnlyAvailable] = useState(true);
  const [supplierTypeFilter, setSupplierTypeFilter] = useState<
    'all' | 'engine' | 'transmission' | 'chassis' | 'subsystem_kit'
  >('all');

  // Tech & Patents State
  const queuedBudgets = gameState
    ? getLatestQueuedBudgets(
        pendingCommands,
        gameState.playerCompany.rdBudgetUsd,
        gameState.playerCompany.marketingBudgetUsd,
        gameState.playerCompany.marketingFocus
      )
    : { rdBudgetUsd: 3500, marketingBudgetUsd: 1500, marketingFocus: 'reliability' as ImageAxis };

  const [rdBudgetDraft, setRdBudgetDraft] = useState(queuedBudgets.rdBudgetUsd);
  const [patentPolicyDrafts, setPatentPolicyDrafts] = useState<
    Record<string, { policy: 'exclusive' | 'open_license' | 'regional_exclusive'; royalty: number }>
  >({});

  useEffect(() => {
    setRdBudgetDraft(queuedBudgets.rdBudgetUsd);
  }, [queuedBudgets.rdBudgetUsd]);

  const currentYear = gameState?.date.year ?? 1900;
  const currentEra = getEraForYear(currentYear);
  const eraThemeId = resolveThemeId(currentYear);

  const companyCaps = useMemo(
    () =>
      gameState
        ? computeCompanyCapabilities(gameState.playerCompany, currentEra, currentYear)
        : null,
    [gameState, currentEra, currentYear]
  );

  const unlockableSkillCount = useMemo(() => {
    if (!gameState) return 0;
    return SKILLS.filter((sk) => canUnlockSkill(gameState.playerCompany, sk.id, currentYear).ok)
      .length;
  }, [gameState, currentYear]);

  const engines = useMemo(
    () =>
      gameState?.playerCompany.components.filter((c) => c.type === 'engine') ?? [],
    [gameState?.playerCompany.components]
  );
  const transmissions = useMemo(
    () =>
      gameState?.playerCompany.components.filter((c) => c.type === 'transmission') ?? [],
    [gameState?.playerCompany.components]
  );
  const chassises = useMemo(
    () =>
      gameState?.playerCompany.components.filter((c) => c.type === 'chassis') ?? [],
    [gameState?.playerCompany.components]
  );

  // Live preview for component designer
  useEffect(() => {
    if (!compSheetOpen || !gameState) return;
    let cancelled = false;
    const draft: StartComponentRdPayload = {
      name: 'Entwurf',
      type: compType,
      engineSpec:
        compType === 'engine'
          ? {
              ...engineSpec,
              displacementCc: Math.round(
                (Math.PI / 4) *
                  Math.pow(engineSpec.boreMm / 10, 2) *
                  (engineSpec.strokeMm / 10) *
                  engineSpec.cylinders
              ),
            }
          : undefined,
      transmissionSpec: compType === 'transmission' ? transSpec : undefined,
      chassisSpec: compType === 'chassis' ? chassisSpec : undefined,
    };

    simWorkerClient
      .previewComponent(gameState, draft)
      .then((res) => {
        if (!cancelled) setCompPreview(res);
      })
      .catch(() => {
        // Ignore transient preview errors
      });

    return () => {
      cancelled = true;
    };
  }, [compSheetOpen, compType, engineSpec, transSpec, chassisSpec, gameState]);

  // Live preview for model / facelift / variant configurator
  useEffect(() => {
    if (!modelSheetOpen || !gameState) return;
    if (!selectedEngineId || !selectedTransId || !selectedChassisId) return;

    let cancelled = false;
    const draft: StartModelDesignPayload = {
      name: 'Entwurf',
      bodyStyleId,
      engineId: selectedEngineId,
      transmissionId: selectedTransId,
      chassisId: selectedChassisId,
      interiorLevel,
      bodyMaterial,
      qaLevel,
      cutCornersActive,
      materialQuality,
      workmanshipQuality,
      tuningFocus,
      paintFinish,
      visualVariantIndex,
      extraFeatures,
      subsystemTechIds,
      supplierKitIds,
      initialPriceUsd,
      enabledRegionIds,
    };

    simWorkerClient
      .previewVehicle(gameState, draft)
      .then((res) => {
        if (!cancelled) setModelPreview(res);
      })
      .catch(() => {
        // Ignore transient preview errors
      });

    return () => {
      cancelled = true;
    };
  }, [
    modelSheetOpen,
    gameState,
    bodyStyleId,
    selectedEngineId,
    selectedTransId,
    selectedChassisId,
    interiorLevel,
    bodyMaterial,
    qaLevel,
    cutCornersActive,
    materialQuality,
    workmanshipQuality,
    tuningFocus,
    paintFinish,
    visualVariantIndex,
    extraFeatures,
    subsystemTechIds,
    supplierKitIds,
    initialPriceUsd,
    enabledRegionIds,
  ]);

  if (!gameState) return null;

  const { playerCompany } = gameState;
  const resolveReg = (id: string) =>
    resolveRegionName(id, activePack, REGION_MAP.get(id)?.defaultName ?? id);
  const resolveSup = (id: string, fallback: string) =>
    resolveSupplierName(id, activePack, fallback);
  const resolveMfr = (id: string, fallback: string) =>
    resolveManufacturerName(id, activePack, fallback);

  const openComponentSheet = (type: ComponentType) => {
    setCompType(type);
    const nextIdx = playerCompany.components.filter((c) => c.type === type).length + 1;
    if (type === 'engine') {
      setCompName(`Motor Typ ${nextIdx}`);
    } else if (type === 'transmission') {
      setCompName(`Getriebe Typ ${nextIdx}`);
    } else {
      setCompName(`Fahrgestell Typ ${nextIdx}`);
    }
    setCompSheetOpen(true);
  };

  const handleQueueComponent = () => {
    const payload: StartComponentRdPayload = {
      name: compName.trim() || `Bauteil ${playerCompany.components.length + 1}`,
      type: compType,
      engineSpec:
        compType === 'engine'
          ? {
              ...engineSpec,
              cooling:
                companyCaps && !companyCaps.unlockedCoolings.includes(engineSpec.cooling)
                  ? 'air'
                  : engineSpec.cooling,
              hasHighCompression: Boolean(
                companyCaps?.unlockedHighCompression && engineSpec.hasHighCompression
              ),
              hasSupercharger: Boolean(
                companyCaps?.unlockedSupercharger && engineSpec.hasSupercharger
              ),
              displacementCc: Math.round(
                (Math.PI / 4) *
                  Math.pow(engineSpec.boreMm / 10, 2) *
                  (engineSpec.strokeMm / 10) *
                  engineSpec.cylinders
              ),
            }
          : undefined,
      transmissionSpec: compType === 'transmission' ? { ...transSpec } : undefined,
      chassisSpec: compType === 'chassis' ? { ...chassisSpec } : undefined,
    };
    queueCommand({ type: 'startComponentRd', payload });
    setCompSheetOpen(false);
  };

  const discardDraft = () => {
    storeModelDraft(null);
    setSavedDraft(null);
  };

  const resumeDraft = (draft: ModelDraft) => {
    const { design } = draft;
    const findModel = (id: string | null) =>
      playerCompany.models.find((m) => m.id === id) ?? null;
    setEditingModel(findModel(draft.editingModelId));
    setVariantParentModel(findModel(draft.variantParentId));
    setVariantLabel(draft.variantLabel);
    setModelName(design.name);
    setBodyStyleId(design.bodyStyleId);
    setSelectedEngineId(design.engineId);
    setSelectedTransId(design.transmissionId);
    setSelectedChassisId(design.chassisId);
    setInteriorLevel(design.interiorLevel);
    setBodyMaterial(design.bodyMaterial);
    setQaLevel(design.qaLevel);
    setCutCornersActive(design.cutCornersActive);
    setMaterialQuality(design.materialQuality);
    setWorkmanshipQuality(design.workmanshipQuality);
    setTuningFocus(design.tuningFocus);
    setPaintFinish(design.paintFinish);
    setVisualVariantIndex(design.visualVariantIndex);
    setExtraFeatures(design.extraFeatures);
    setSubsystemTechIds(design.subsystemTechIds);
    setSupplierKitIds(design.supplierKitIds);
    setPriceTouched(draft.priceTouched);
    if (draft.priceTouched) setInitialPriceUsd(design.initialPriceUsd);
    setEnabledRegionIds(design.enabledRegionIds);
    setModelStep(draft.step);
    setModelSheetOpen(true);
  };

  const openNewModelSheet = () => {
    setEditingModel(null);
    setVariantParentModel(null);
    setVariantLabel('Sport');
    const modelNum = playerCompany.models.length + 1;
    setModelName(`Automagnat Typ ${modelNum}`);
    const availBody =
      STATIC_DATASET.bodyStyles.find(
        (b) =>
          b.availableFromYear <= currentYear &&
          (b.obsoleteAfterYear === undefined || b.obsoleteAfterYear >= currentYear)
      ) ?? STATIC_DATASET.bodyStyles[0];
    setBodyStyleId(availBody.id);
    const eng = engines.find((e) => e.status === 'ready') ?? engines[0];
    const tr = transmissions.find((t) => t.status === 'ready') ?? transmissions[0];
    const ch = chassises.find((c) => c.status === 'ready') ?? chassises[0];
    setSelectedEngineId(eng?.id ?? '');
    setSelectedTransId(tr?.id ?? '');
    setSelectedChassisId(ch?.id ?? '');
    setInteriorLevel('standard');
    setBodyMaterial('wood_steel');
    setQaLevel(1.0);
    setCutCornersActive(false);
    setMaterialQuality(Math.min(50, companyCaps?.maxMaterialQuality ?? 50));
    setWorkmanshipQuality(Math.min(48, companyCaps?.maxWorkmanshipQuality ?? 48));
    setTuningFocus('balanced');
    setPaintFinish('standard_color');
    setVisualVariantIndex(1);
    setExtraFeatures([]);
    setSubsystemTechIds([]);
    setSupplierKitIds([]);
    setPriceTouched(false);
    setEnabledRegionIds([playerCompany.homeRegionId]);
    setModelStep(1);
    setModelSheetOpen(true);
  };

  const openFaceliftSheet = (model: VehicleModel) => {
    setEditingModel(model);
    setVariantParentModel(null);
    setVariantLabel(model.variantLabel ?? 'Spezial');
    setModelName(model.name);
    setBodyStyleId(model.bodyStyleId);
    setSelectedEngineId(model.engineId);
    setSelectedTransId(model.transmissionId);
    setSelectedChassisId(model.chassisId);
    setInteriorLevel(model.interiorLevel);
    setBodyMaterial(model.bodyMaterial);
    setQaLevel(Math.min(model.qaLevel, companyCaps?.maxQaLevel ?? 1.5));
    setCutCornersActive(model.cutCornersActive);
    setMaterialQuality(Math.min(model.materialQuality ?? 50, companyCaps?.maxMaterialQuality ?? 100));
    setWorkmanshipQuality(Math.min(model.workmanshipQuality ?? 50, companyCaps?.maxWorkmanshipQuality ?? 100));
    setTuningFocus(model.tuningFocus ?? 'balanced');
    setPaintFinish(model.paintFinish ?? 'standard_color');
    setVisualVariantIndex(model.visualVariantIndex ?? 1);
    setExtraFeatures(model.extraFeatures ? [...model.extraFeatures] : []);
    setSubsystemTechIds(model.subsystemTechIds.filter(isVehicleEquipmentTech));
    setSupplierKitIds([...model.supplierKitIds]);
    setPriceTouched(true);
    setInitialPriceUsd(
      model.regionalPrices[playerCompany.homeRegionId] ??
        Math.round(model.unitCostUsd * 1.35)
    );
    setEnabledRegionIds(
      Object.entries(model.regionalSalesEnabled)
        .filter(([, enabled]) => enabled)
        .map(([id]) => id)
    );
    setModelStep(1);
    setModelSheetOpen(true);
  };

  const openVariantSheet = (parent: VehicleModel) => {
    const existingCount = playerCompany.models.filter((m) => m.parentModelId === parent.id).length;
    const defaultLabel = existingCount === 0 ? 'Sport' : existingCount === 1 ? 'Luxus' : 'Spezial';
    setEditingModel(null);
    setVariantParentModel(parent);
    setVariantLabel(defaultLabel);
    setModelName(`${parent.name} ${defaultLabel}`);
    setBodyStyleId(parent.bodyStyleId);
    const altEngine =
      engines.find((e) => e.status === 'ready' && e.id !== parent.engineId)?.id ?? parent.engineId;
    setSelectedEngineId(altEngine);
    setSelectedTransId(parent.transmissionId);
    setSelectedChassisId(parent.chassisId);
    setInteriorLevel(parent.interiorLevel);
    setBodyMaterial(parent.bodyMaterial);
    setQaLevel(Math.min(parent.qaLevel, companyCaps?.maxQaLevel ?? 1.5));
    setCutCornersActive(false);
    setMaterialQuality(Math.min(parent.materialQuality ?? 50, companyCaps?.maxMaterialQuality ?? 100));
    setWorkmanshipQuality(Math.min(parent.workmanshipQuality ?? 50, companyCaps?.maxWorkmanshipQuality ?? 100));
    setTuningFocus(defaultLabel === 'Sport' ? 'sport' : defaultLabel === 'Luxus' ? 'comfort' : parent.tuningFocus ?? 'balanced');
    setPaintFinish(parent.paintFinish ?? 'standard_color');
    setVisualVariantIndex(parent.visualVariantIndex ?? 1);
    setExtraFeatures(parent.extraFeatures ? [...parent.extraFeatures] : []);
    setSubsystemTechIds(parent.subsystemTechIds.filter(isVehicleEquipmentTech));
    setSupplierKitIds([...parent.supplierKitIds]);
    const baseHomePrice =
      parent.regionalPrices[playerCompany.homeRegionId] ?? Math.round(parent.unitCostUsd * 1.35);
    setPriceTouched(true);
    setInitialPriceUsd(Math.max(100, baseHomePrice + 120));
    const enabled = Object.entries(parent.regionalSalesEnabled)
      .filter(([, on]) => on)
      .map(([id]) => id);
    setEnabledRegionIds(enabled.length > 0 ? enabled : [playerCompany.homeRegionId]);
    setModelStep(1);
    setModelSheetOpen(true);
  };

  const handleSubmitModelSheet = () => {
    if (!selectedEngineId || !selectedTransId || !selectedChassisId) return;
    if (editingModel) {
      queueCommand({
        type: 'startFacelift',
        payload: {
          modelId: editingModel.id,
          engineId: selectedEngineId,
          transmissionId: selectedTransId,
          chassisId: selectedChassisId,
          interiorLevel,
          bodyMaterial,
          qaLevel,
          cutCornersActive,
          materialQuality,
          workmanshipQuality,
          tuningFocus,
          paintFinish,
          visualVariantIndex,
          extraFeatures: [...extraFeatures],
          subsystemTechIds: [...subsystemTechIds],
          supplierKitIds: [...supplierKitIds],
        },
      });
      const oldHomePrice = editingModel.regionalPrices[playerCompany.homeRegionId];
      if (oldHomePrice !== undefined && Math.round(initialPriceUsd) !== Math.round(oldHomePrice)) {
        queueCommand({
          type: 'setModelPrice',
          payload: {
            modelId: editingModel.id,
            regionId: playerCompany.homeRegionId,
            priceUsd: Math.round(initialPriceUsd),
          },
        });
      }
    } else if (variantParentModel) {
      const cleanLabel = variantLabel.trim() || 'Spezial';
      queueCommand({
        type: 'createModelVariant',
        payload: {
          parentModelId: variantParentModel.id,
          variantLabel: cleanLabel,
          name: modelName.trim() || `${variantParentModel.name} ${cleanLabel}`,
          engineId: selectedEngineId,
          transmissionId: selectedTransId,
          interiorLevel,
          bodyMaterial,
          qaLevel,
          cutCornersActive,
          materialQuality,
          workmanshipQuality,
          tuningFocus,
          paintFinish,
          visualVariantIndex,
          extraFeatures: [...extraFeatures],
          subsystemTechIds: [...subsystemTechIds],
          supplierKitIds: [...supplierKitIds],
          initialPriceUsd: Math.max(100, Math.round(initialPriceUsd)),
          enabledRegionIds:
            enabledRegionIds.length > 0
              ? enabledRegionIds
              : [playerCompany.homeRegionId],
        },
      });
    } else {
      queueCommand({
        type: 'startModelDesign',
        payload: {
          name: modelName.trim() || `Modell ${playerCompany.models.length + 1}`,
          bodyStyleId,
          engineId: selectedEngineId,
          transmissionId: selectedTransId,
          chassisId: selectedChassisId,
          interiorLevel,
          bodyMaterial,
          qaLevel,
          cutCornersActive,
          materialQuality,
          workmanshipQuality,
          tuningFocus,
          paintFinish,
          visualVariantIndex,
          extraFeatures: [...extraFeatures],
          subsystemTechIds: [...subsystemTechIds],
          supplierKitIds: [...supplierKitIds],
          initialPriceUsd: Math.max(100, Math.round(initialPriceUsd)),
          enabledRegionIds:
            enabledRegionIds.length > 0
              ? enabledRegionIds
              : [playerCompany.homeRegionId],
        },
      });
    }
    discardDraft();
    setModelSheetOpen(false);
  };

  const hasAllCoreComponents =
    engines.length > 0 && transmissions.length > 0 && chassises.length > 0;

  // Parts or base models can disappear while a draft waits
  const draftParts = savedDraft
    ? [savedDraft.design.engineId, savedDraft.design.transmissionId, savedDraft.design.chassisId]
    : [];
  const draftBases = savedDraft
    ? [savedDraft.editingModelId, savedDraft.variantParentId].filter((id) => id !== null)
    : [];
  const resumableDraft =
    savedDraft &&
    !modelSheetOpen &&
    draftParts.every((id) => playerCompany.components.some((c) => c.id === id)) &&
    draftBases.every((id) => playerCompany.models.some((m) => m.id === id))
      ? savedDraft
      : null;

  // Helpers for live configurator preview
  const selectedEngineComp = engines.find((c) => c.id === selectedEngineId);
  const selectedChassisComp = chassises.find((c) => c.id === selectedChassisId);
  const previewUnitCost = modelPreview?.unitCostUsd ?? editingModel?.unitCostUsd ?? 480;
  const unitMarginUsd = initialPriceUsd - previewUnitCost;
  const marginPct =
    initialPriceUsd > 0 ? Math.round((unitMarginUsd / initialPriceUsd) * 100) : 0;

  const availableSupplierKits = STATIC_DATASET.suppliers.flatMap((sup) =>
    sup.catalogOfferings
      .filter(
        (off) =>
          off.componentType === 'subsystem_kit' &&
          off.availableFromYear <= currentYear &&
          (off.availableUntilYear === undefined || off.availableUntilYear >= currentYear)
      )
      .map((off) => ({
        supplierId: sup.id,
        supplierName: resolveSup(sup.id, sup.defaultName),
        offering: off,
      }))
  );

  // Live compliance warnings inside model configurator
  const previewTags = new Set<string>();
  if (bodyMaterial === 'all_steel') previewTags.add('all_steel_body');
  for (const comp of [
    selectedEngineComp,
    transmissions.find((c) => c.id === selectedTransId),
    selectedChassisComp,
  ]) {
    if (!comp) continue;
    for (const t of comp.complianceTags) previewTags.add(t);
    if (comp.engineSpec?.hasElectricStarter) previewTags.add('electric_starter');
  }
  for (const techId of subsystemTechIds) {
    const tech = TECH_MAP.get(techId);
    if (tech) {
      for (const t of tech.complianceTags) previewTags.add(t);
    }
  }
  for (const kitId of supplierKitIds) {
    const match = availableSupplierKits.find((k) => k.offering.offeringId === kitId);
    if (match) {
      for (const t of match.offering.grantedComplianceTags) previewTags.add(t);
    }
  }

  const configuratorRegWarnings: Array<{ region: string; text: string; isBan: boolean }> = [];
  for (const regState of gameState.activeRegulations) {
    const regDef = STATIC_DATASET.regulations.find((r) => r.id === regState.regulationId);
    if (!regDef) continue;
    const overlapRegions = regDef.regionIds.filter((rId) =>
      enabledRegionIds.includes(rId)
    );
    if (overlapRegions.length === 0) continue;

    if (regDef.requirement.requiredComplianceTags) {
      const missing = regDef.requirement.requiredComplianceTags.filter(
        (t) => !previewTags.has(t)
      );
      if (missing.length > 0) {
        configuratorRegWarnings.push({
          region: overlapRegions.map(resolveReg).join(', '),
          text: `${regDef.name}${regState.status === 'announced' ? ` (in ${regState.quartersUntilEffective} Q)` : ''}: benötigt ${missing.map(formatComplianceTag).join(', ')}`,
          isBan: regDef.enforcementType === 'mandate' && regState.status === 'active',
        });
      }
    }
    if (regDef.requirement.maxDisplacementTaxFormula?.type === 'rac_hp') {
      const rac = modelPreview?.racHorsepower ?? selectedEngineComp?.racHorsepower ?? 0;
      const threshold = regDef.requirement.maxDisplacementTaxFormula.threshold;
      if (rac > threshold) {
        configuratorRegWarnings.push({
          region: overlapRegions.map(resolveReg).join(', '),
          text: `${regDef.name}: ${rac.toFixed(1)} Steuer-PS über dem Grenzwert ${threshold}`,
          isBan: false,
        });
      }
    }
  }

  // Queued counts & checks
  const queuedComponents = pendingCommands.filter(
    (c) => c.type === 'startComponentRd' || c.type === 'buySupplierComponent'
  );
  const queuedModels = pendingCommands.filter(
    (c) =>
      c.type === 'startModelDesign' ||
      c.type === 'startFacelift' ||
      c.type === 'createModelVariant'
  );
  const queuedTechCmd = pendingCommands.find((c) => c.type === 'startTechResearch');

  // Suppliers list
  const visibleSuppliers = STATIC_DATASET.suppliers.filter((sup) =>
    supplierOnlyAvailable ? sup.foundedYear <= currentYear : true
  );

  // Owned & AI patents
  const ownedPatents = gameState.patents.filter(
    (p) =>
      p.ownerCompanyId === playerCompany.id &&
      p.expiresQuarter > gameState.date.totalQuartersElapsed
  );
  const aiPatents = gameState.patents.filter(
    (p) =>
      p.ownerCompanyId !== playerCompany.id &&
      p.expiresQuarter > gameState.date.totalQuartersElapsed
  );

  // Estimated R&D speed helper
  const estimatedRdPointsPerQ = Math.round(
    145 * Math.pow(Math.max(0, rdBudgetDraft) / 3500, 0.85)
  );

  return (
    <div className="flex flex-col gap-3.5">
      <SegmentedTabs<RdSubTab>
        size="sm"
        value={rdSubTab}
        onChange={setRdSubTab}
        options={[
          {
            value: 'models',
            label: 'Modelle',
            badge: playerCompany.models.filter((m) => m.status !== 'discontinued').length,
          },
          {
            value: 'components',
            label: 'Bauteile',
            badge: playerCompany.components.length,
          },
          {
            value: 'patents',
            label: 'Forschung',
            badge: playerCompany.activeTechProject ? '●' : undefined,
          },
          {
            value: 'suppliers',
            label: 'Einkauf',
            badge: STATIC_DATASET.suppliers.filter((s) => s.foundedYear <= currentYear)
              .length,
          },
          {
            value: 'skills',
            label: 'Kompetenz',
            badge: unlockableSkillCount > 0 ? unlockableSkillCount : undefined,
          },
        ]}
      />

      {/* ==================== SUB-TAB: KOMPETENZEN & PERSONAL ==================== */}
      {rdSubTab === 'skills' && <SkillTreePanel />}

      {/* ==================== SUB-TAB 1: MODELLE ==================== */}
      {rdSubTab === 'models' && (
        <div className="flex flex-col gap-3">
          {resumableDraft && (
            <EraCard
              variant="accent"
              title="Angefangener Entwurf"
              subtitle={`„${resumableDraft.design.name}“, Schritt ${resumableDraft.step} von 4`}
            >
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => resumeDraft(resumableDraft)}
                  className="era-btn era-btn-primary flex-1 text-sm"
                >
                  Weiter entwerfen
                </button>
                <button
                  type="button"
                  onClick={discardDraft}
                  className="era-btn era-btn-secondary px-3 text-xs"
                >
                  Verwerfen
                </button>
              </div>
            </EraCard>
          )}
          <div>
            {!hasAllCoreComponents ? (
              <div className="flex flex-col gap-2.5 rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[var(--bg-elevated)] p-3">
                <div className="flex items-start gap-2 text-xs font-ui text-[var(--text-primary)]">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-yellow-text)]" />
                  <div>
                    <div className="font-bold">
                      Für ein Auto fehlen noch Bauteile
                    </div>
                    <p className="mt-0.5 text-[var(--text-secondary)]">
                      {[
                        engines.length === 0 ? 'ein Motor' : null,
                        transmissions.length === 0 ? 'ein Getriebe' : null,
                        chassises.length === 0 ? 'ein Fahrgestell' : null,
                      ]
                        .filter(Boolean)
                        .join(', ')}
                      . Selbst entwickeln geht immer, kaufen nur, wenn ein Zulieferer das Teil schon
                      anbietet.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <button
                    type="button"
                    onClick={() => setRdSubTab('components')}
                    className="era-btn era-btn-primary text-xs"
                  >
                    <Wrench className="h-4 w-4" />
                    <span>Bauteile entwickeln</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRdSubTab('suppliers')}
                    className="era-btn era-btn-secondary text-xs"
                  >
                    <ShoppingBag className="h-4 w-4" />
                    <span>Bauteile kaufen</span>
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={openNewModelSheet}
                className="era-btn era-btn-primary w-full min-h-[48px]"
              >
                <Plus className="h-5 w-5" />
                <span>Neues Modell entwerfen</span>
              </button>
            )}
          </div>

          {queuedModels.length > 0 && (
            <div
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--border-primary)',
              }}
              className="rounded-[var(--radius-control)] border px-3 py-2 text-xs font-ui text-[var(--text-primary)]"
            >
              <strong>Vorgemerkt ({queuedModels.length}):</strong>{' '}
              {queuedModels
                .map((c) =>
                  c.type === 'startModelDesign'
                    ? `Neuentwurf „${c.payload.name}“`
                    : c.type === 'createModelVariant'
                      ? `Variante „${c.payload.name || c.payload.variantLabel}“`
                      : 'Überarbeitung'
                )
                .join(', ')}{' '}
              — startet beim nächsten Quartalswechsel.
            </div>
          )}

          {playerCompany.models.length === 0 ? (
            <EraCard variant="subtle">
              <p className="font-ui text-center text-xs text-[var(--text-muted)] py-3">
                Sie haben noch kein Fahrzeugmodell entworfen.
              </p>
            </EraCard>
          ) : (
            <div className="flex flex-col gap-3">
              {(() => {
                const orderedModels: VehicleModel[] = [];
                const seenIds = new Set<string>();
                for (const base of playerCompany.models) {
                  if (!base.parentModelId) {
                    orderedModels.push(base);
                    seenIds.add(base.id);
                    for (const v of playerCompany.models) {
                      if (v.parentModelId === base.id) {
                        orderedModels.push(v);
                        seenIds.add(v.id);
                      }
                    }
                  }
                }
                for (const m of playerCompany.models) {
                  if (!seenIds.has(m.id)) {
                    orderedModels.push(m);
                  }
                }
                const variantsTechUnlocked =
                  playerCompany.unlockedTechIds.includes('tech_modular_variants');

                return orderedModels.map((model) => {
                  const eng = playerCompany.components.find((c) => c.id === model.engineId);
                  const ch = playerCompany.components.find((c) => c.id === model.chassisId);
                  const body = STATIC_DATASET.bodyStyles.find(
                    (b) => b.id === model.bodyStyleId
                  );
                  const enabledRegs = Object.entries(model.regionalSalesEnabled).filter(
                    ([, en]) => en
                  );
                  const hasBan = enabledRegs.some(
                    ([rId]) => model.complianceByRegion[rId]?.status === 'banned'
                  );
                  const hasPenalty = enabledRegs.some(
                    ([rId]) => model.complianceByRegion[rId]?.status === 'penalized'
                  );
                  const isDiscontinueQueued = pendingCommands.some(
                    (c) =>
                      c.type === 'discontinueModel' && c.payload.modelId === model.id
                  );
                  const isFaceliftQueued = pendingCommands.some(
                    (c) => c.type === 'startFacelift' && c.payload.modelId === model.id
                  );
                  const activeCampaignCount = (playerCompany.marketingCampaigns ?? []).filter(
                    (c) => c.modelId === model.id && c.quartersRemaining > 0
                  ).length;

                  const rdPct =
                    model.rdRequired > 0
                      ? Math.min(100, Math.round((model.rdProgress / model.rdRequired) * 100))
                      : 100;

                  const statusLabel =
                    model.status === 'active'
                      ? 'Serienreif'
                      : model.status === 'facelift'
                        ? 'Wird überarbeitet'
                        : model.status === 'in_rd'
                          ? 'In Entwicklung'
                          : 'Eingestellt';

                  const statusTone: 'green' | 'yellow' | 'red' =
                    model.status === 'active'
                      ? hasBan
                        ? 'red'
                        : hasPenalty
                          ? 'yellow'
                          : 'green'
                      : model.status === 'discontinued'
                        ? 'red'
                        : 'yellow';

                  const homePrice =
                    model.regionalPrices[playerCompany.homeRegionId] ??
                    Math.round(model.unitCostUsd * 1.35);

                  const extrasList = model.extraFeatures ?? [];
                  const hasCustomTrim =
                    (model.materialQuality ?? 50) !== 50 ||
                    (model.workmanshipQuality ?? 50) !== 50 ||
                    (model.tuningFocus && model.tuningFocus !== 'balanced') ||
                    (model.paintFinish && model.paintFinish !== 'standard_color') ||
                    extrasList.length > 0;

                  return (
                    <div
                      key={model.id}
                      className={
                        model.parentModelId
                          ? 'ml-3 border-l-2 border-[var(--accent-primary)] pl-2.5'
                          : ''
                      }
                    >
                      <EraCard
                        title={model.name}
                        subtitle={`${body?.name ?? model.bodyStyleId} · ${model.bodyMaterial === 'all_steel' ? 'Ganzstahl' : 'Holz/Stahl'} · seit ${model.ageQuarters} Quartalen im Verkauf`}
                        headerRight={
                          <div className="flex flex-wrap items-center justify-end gap-1.5">
                            <MediaReviewBadge review={model.mediaReview} />
                            <TrafficBadge status={statusTone} label={statusLabel} size="sm" />
                          </div>
                        }
                      >
                        <div className="flex flex-col gap-3">
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 sm:items-center">
                            <VehicleSilhouette
                              bodyStyleId={model.bodyStyleId}
                              wheelbaseMm={ch?.chassisSpec?.wheelbaseMm ?? 2550}
                              cylinders={eng?.engineSpec?.cylinders ?? 2}
                              eraThemeId={eraThemeId}
                              bodyMaterial={model.bodyMaterial}
                              visualVariantIndex={model.visualVariantIndex}
                              svgGeometry={body?.svgGeometry}
                              compact
                            />
                            <div className="grid grid-cols-2 gap-1.5 text-xs">
                              <StatPill
                                label="Stückkosten"
                                value={formatCurrency(model.unitCostUsd)}
                              />
                              <StatPill
                                label="Heimatpreis"
                                value={formatCurrency(homePrice)}
                                tone={homePrice > model.unitCostUsd ? 'good' : 'bad'}
                              />
                              <StatPill
                                label="Sicherheit"
                                value={`${model.safetyStars.toFixed(1)} ★`}
                              />
                              <StatPill
                                label="Steuer-PS / Gewicht"
                                value={`${model.racHorsepower.toFixed(1)} · ${model.weightKg}kg`}
                              />
                            </div>
                          </div>

                          {(model.status === 'in_rd' || model.status === 'facelift') && (
                            <div>
                              <div className="font-mono-num flex justify-between text-[11px] font-semibold text-[var(--text-secondary)]">
                                <span>Fortschritt der Entwicklung</span>
                                <span>
                                  {Math.round(model.rdProgress)} / {model.rdRequired} Pkt. ({rdPct} %)
                                </span>
                              </div>
                              <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                                <div
                                  style={{
                                    width: `${rdPct}%`,
                                    backgroundColor: 'var(--accent-primary)',
                                  }}
                                  className="h-full rounded-full"
                                />
                              </div>
                            </div>
                          )}

                          <div className="flex flex-wrap gap-1.5 text-[11px] font-ui">
                            {model.parentModelId && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-primary)] bg-[var(--accent-soft)] px-2 py-0.5 font-semibold text-[var(--accent-text)]">
                                <GitBranch className="h-3 w-3" />
                                Variante: {model.variantLabel || 'Spezial'}
                              </span>
                            )}
                            {model.platformSharingDiscountPct > 0 && (
                              <span className="rounded-full border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-2 py-0.5 font-semibold text-[var(--status-green-text)]">
                                {model.platformSharingDiscountPct} % Entwicklung gespart
                              </span>
                            )}
                            {activeCampaignCount > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-full border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-2 py-0.5 font-semibold text-[var(--status-green-text)]">
                                <Megaphone className="h-3 w-3" />
                                {activeCampaignCount} Kampagne(n)
                              </span>
                            )}
                            {hasCustomTrim && (
                              <span
                                title={extrasList
                                  .map((ef) => {
                                    const def = EXTRA_FEATURE_MAP.get(ef.featureId);
                                    return `${def?.name ?? ef.featureId} (${ef.mode === 'standard' ? 'Serie' : 'Aufpreis'})`;
                                  })
                                  .join(', ')}
                                className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[var(--text-secondary)]"
                              >
                                Mat. {model.materialQuality ?? 50} · Verarb.{' '}
                                {model.workmanshipQuality ?? 50}
                                {extrasList.length > 0 ? ` · ${extrasList.length} Extra(s)` : ''}
                              </span>
                            )}
                            {model.cutCornersActive && (
                              <span className="rounded-full border border-[var(--status-red-border)] bg-[var(--status-red-bg)] px-2 py-0.5 font-semibold text-[var(--status-red-text)]">
                                Spar-Risiko aktiv (-14% Kosten)
                              </span>
                            )}
                            <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[var(--text-secondary)]">
                              Prüfung {Math.round(model.qaLevel * 100)} % · {enabledRegs.length} Märkte · Absatz gesamt: {formatNumber(model.cumulativeUnitsSold)}
                            </span>
                          </div>

                          {model.status !== 'discontinued' && (
                            <div className="grid grid-cols-2 gap-2 pt-1">
                              {model.status === 'active' &&
                                !playerCompany.factories.some((f) => f.assignedModelId === model.id) && (
                                  <button
                                    type="button"
                                    onClick={() => setActiveTab('production')}
                                    className="era-btn era-btn-primary col-span-2 text-xs"
                                  >
                                    <Hammer className="h-3.5 w-3.5" />
                                    <span>Einem Werk zuweisen</span>
                                  </button>
                                )}
                              {model.status !== 'in_rd' && (
                                <button
                                  type="button"
                                  onClick={() => openSalesSheet(model.id)}
                                  className="era-btn era-btn-primary px-2 text-xs"
                                >
                                  <Megaphone className="h-3.5 w-3.5" />
                                  <span>Preis und Werbung</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isFaceliftQueued || isDiscontinueQueued}
                                onClick={() => openFaceliftSheet(model)}
                                className="era-btn era-btn-secondary px-2 text-xs"
                              >
                                <RefreshCw className="h-3.5 w-3.5" />
                                <span>
                                  {isFaceliftQueued
                                    ? 'Überarbeitung geplant'
                                    : 'Überarbeiten'}
                                </span>
                              </button>
                              {!model.parentModelId && model.status !== 'in_rd' && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    variantsTechUnlocked
                                      ? openVariantSheet(model)
                                      : setRdSubTab('patents')
                                  }
                                  className="era-btn era-btn-secondary text-xs"
                                  title={
                                    variantsTechUnlocked
                                      ? 'Neue Motorisierung oder Ausstattungsvariante dieses Modells erstellen'
                                      : 'Technologie „Baukasten- & Variantenfertigung“ (ab 1908) erforderlich'
                                  }
                                >
                                  {variantsTechUnlocked ? (
                                    <GitBranch className="h-3.5 w-3.5" />
                                  ) : (
                                    <Lock className="h-3.5 w-3.5" />
                                  )}
                                  <span>
                                    {variantsTechUnlocked ? 'Variante' : 'Variante, ab 1908'}
                                  </span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isDiscontinueQueued}
                                onClick={() =>
                                  queueCommand({
                                    type: 'discontinueModel',
                                    payload: { modelId: model.id },
                                  })
                                }
                                className="era-btn era-btn-secondary text-xs"
                              >
                                <span>
                                  {isDiscontinueQueued ? 'Wird eingestellt' : 'Einstellen'}
                                </span>
                              </button>
                            </div>
                          )}
                        </div>
                      </EraCard>
                    </div>
                  );
                });
              })()}
            </div>
          )}
        </div>
      )}

      {/* ==================== SUB-TAB 2: BAUKASTEN ==================== */}
      {rdSubTab === 'components' && (
        <div className="flex flex-col gap-3">
          <EraCard
            title="Eigene Bauteile entwickeln"
          >
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => openComponentSheet('engine')}
                className="era-btn era-btn-primary px-1 text-xs"
              >
                <span>Neuer Motor</span>
              </button>
              <button
                type="button"
                onClick={() => openComponentSheet('transmission')}
                className="era-btn era-btn-primary px-1 text-xs"
              >
                <span>Neues Getriebe</span>
              </button>
              <button
                type="button"
                onClick={() => openComponentSheet('chassis')}
                className="era-btn era-btn-primary px-1 text-xs"
              >
                <span>Neues Fahrgestell</span>
              </button>
            </div>
          </EraCard>

          {queuedComponents.length > 0 && (
            <div
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--border-primary)',
              }}
              className="rounded-[var(--radius-control)] border px-3 py-2 text-xs font-ui text-[var(--text-primary)]"
            >
              <strong>Vorgemerkte Bauteile ({queuedComponents.length}):</strong>{' '}
              {queuedComponents
                .map((c) => {
                  if (c.type === 'startComponentRd') return c.payload.name;
                  const sup = STATIC_DATASET.suppliers.find((s) => s.id === c.payload.supplierId);
                  const off = sup?.catalogOfferings.find(
                    (o) => o.offeringId === c.payload.offeringId
                  );
                  return c.payload.customName || off?.name || c.payload.offeringId;
                })
                .join(', ')}
            </div>
          )}

          {playerCompany.components.length === 0 ? (
            <EraCard variant="subtle">
              <p className="font-ui py-3 text-center text-xs text-[var(--text-muted)]">
                Noch keine Bauteile im Bestand. Starten Sie eine Eigenentwicklung oder kaufen Sie fertige Teile im Tab „Einkauf“.
              </p>
            </EraCard>
          ) : (
            <div className="flex flex-col gap-2.5">
              {[...playerCompany.components].reverse().map((comp) => {
                const typeLabel =
                  comp.type === 'engine'
                    ? 'Motor'
                    : comp.type === 'transmission'
                      ? 'Getriebe'
                      : 'Fahrgestell';
                const pct =
                  comp.rdRequired > 0
                    ? Math.min(100, Math.round((comp.rdProgress / comp.rdRequired) * 100))
                    : 100;

                return (
                  <EraCard
                    key={comp.id}
                    collapsible
                    title={comp.name}
                    subtitle={`${typeLabel}${
                      comp.isSupplierPart && comp.supplierId
                        ? ` · Zulieferer: ${resolveSup(comp.supplierId, comp.supplierId)}`
                        : ' · Eigenkonstruktion'
                    }`}
                    headerRight={
                      <TrafficBadge
                        size="sm"
                        status={comp.status === 'ready' ? 'green' : 'yellow'}
                        label={comp.status === 'ready' ? 'Serienreif' : `Entwicklung ${pct}%`}
                      />
                    }
                  >
                    <div className="flex flex-col gap-2 text-xs">
                      <div className="flex flex-wrap gap-2 font-mono-num">
                        <span className="rounded bg-[var(--bg-subtle)] px-2 py-0.5 font-semibold text-[var(--text-primary)]">
                          Kosten: {formatCurrency(comp.unitCostUsd)}
                        </span>
                        <span className="rounded bg-[var(--bg-subtle)] px-2 py-0.5 text-[var(--text-secondary)]">
                          {comp.weightKg} kg
                        </span>
                        {comp.engineSpec && (() => {
                          const em = computeEngineEngineering(
                            comp.engineSpec,
                            currentEra,
                            playerCompany.unlockedTechIds
                          );
                          return (
                            <>
                              <span className="rounded bg-[var(--bg-subtle)] px-2 py-0.5 text-[var(--text-secondary)]">
                                {comp.engineSpec.cylinders} Zyl. {em.layoutProfile.label} · {em.displacementCc} ccm
                              </span>
                              <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 font-semibold text-[var(--accent-text)]">
                                {em.horsepowerPs} PS · {em.torqueNm} Nm
                              </span>
                              <span className="rounded bg-[var(--bg-subtle)] px-2 py-0.5 text-[var(--text-secondary)]">
                                Block {em.blockSizeClass} ({em.blockLengthCm}×{em.blockWidthCm} cm) · {comp.racHorsepower.toFixed(1)} Steuer-PS
                              </span>
                            </>
                          );
                        })()}
                        {comp.transmissionSpec && (() => {
                          const tm = computeTransmissionEngineering(comp.transmissionSpec);
                          return (
                            <>
                              <span className="rounded bg-[var(--bg-subtle)] px-2 py-0.5 text-[var(--text-secondary)]">
                                {comp.transmissionSpec.gears}-Gang (
                                {comp.transmissionSpec.shiftType === 'synchromesh'
                                  ? 'Synchron'
                                  : comp.transmissionSpec.shiftType === 'planetary'
                                    ? 'Planeten'
                                    : 'Schubrad'}
                                )
                              </span>
                              <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 font-semibold text-[var(--accent-text)]">
                                max. {tm.effectiveMaxTorqueNm} Nm · {tm.driveTypeLabel}
                              </span>
                            </>
                          );
                        })()}
                        {comp.chassisSpec && (() => {
                          const cm = computeChassisEngineering(comp.chassisSpec);
                          return (
                            <>
                              <span className="rounded bg-[var(--bg-subtle)] px-2 py-0.5 text-[var(--text-secondary)]">
                                {cm.wheelbaseMm}×{cm.trackWidthMm} mm
                              </span>
                              <span className="rounded bg-[var(--accent-soft)] px-2 py-0.5 font-semibold text-[var(--accent-text)]">
                                Motorraum {cm.baySizeClass} (max. {cm.maxEngineLengthCm}×{cm.maxEngineWidthCm} cm / {cm.maxEngineWeightKg} kg)
                              </span>
                            </>
                          );
                        })()}
                      </div>

                      {comp.status === 'in_rd' && (
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                          <div
                            style={{
                              width: `${pct}%`,
                              backgroundColor: 'var(--accent-primary)',
                            }}
                            className="h-full rounded-full"
                          />
                        </div>
                      )}

                      {comp.complianceTags.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {comp.complianceTags.map((tag) => (
                            <span
                              key={tag}
                              className="font-ui rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[10px] text-[var(--text-secondary)]"
                            >
                              {formatComplianceTag(tag)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </EraCard>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ==================== SUB-TAB 3: ZULIEFERER ==================== */}
      {rdSubTab === 'suppliers' && (
        <div className="flex flex-col gap-3">
          <EraCard
            title="Teile von Zulieferern"
            subtitle="Fertige Teile: sofort da, aber teurer pro Auto"
            headerRight={<ShoppingBag className="h-4 w-4 text-[var(--accent-text)]" />}
          >
            <div className="flex flex-col gap-2.5">
              <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1.5 text-xs">
                <span className="font-ui font-semibold text-[var(--text-primary)]">
                  Nur Teile zeigen, die es {currentYear} schon gibt
                </span>
                <input
                  type="checkbox"
                  checked={supplierOnlyAvailable}
                  onChange={(e) => setSupplierOnlyAvailable(e.target.checked)}
                  className="h-5 w-5 accent-[var(--accent-primary)] cursor-pointer"
                />
              </label>

              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                {(
                  [
                    { id: 'all', label: 'Alle' },
                    { id: 'engine', label: 'Motoren' },
                    { id: 'transmission', label: 'Getriebe' },
                    { id: 'chassis', label: 'Fahrgestell' },
                    { id: 'subsystem_kit', label: 'Pakete' },
                  ] as const
                ).map((tab) => {
                  const active = supplierTypeFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setSupplierTypeFilter(tab.id)}
                      className={`min-h-[44px] rounded-[var(--radius-control)] border px-2 text-xs font-ui font-semibold cursor-pointer ${
                        active
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </EraCard>

          {visibleSuppliers.map((supplier) => {
            const supName = resolveSup(supplier.id, supplier.defaultName);
            const supRegion = resolveReg(supplier.homeRegionId);
            const supFounded = supplier.foundedYear <= currentYear;

            const filteredOfferings = supplier.catalogOfferings.filter((off) => {
              const typeMatches =
                supplierTypeFilter === 'all' ||
                off.componentType === supplierTypeFilter;
              if (!typeMatches) return false;
              if (!supplierOnlyAvailable) return true;
              return (
                off.availableFromYear <= currentYear &&
                (off.availableUntilYear === undefined ||
                  off.availableUntilYear >= currentYear)
              );
            });

            if (filteredOfferings.length === 0 && supplierOnlyAvailable) {
              return null;
            }

            return (
              <EraCard
                key={supplier.id}
                title={supName}
                subtitle={`${supRegion} · Gegr. ${supplier.foundedYear} · Qualität ${Math.round(supplier.qualityScore * 100)} % · Ausfallrisiko ${(supplier.supplyRiskBase * 100).toFixed(1)} %`}
                headerRight={
                  !supFounded ? (
                    <span className="font-mono-num inline-flex items-center gap-1 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[11px] font-bold text-[var(--text-muted)]">
                      <Lock className="h-3 w-3" />
                      Ab {supplier.foundedYear}
                    </span>
                  ) : undefined
                }
              >
                {filteredOfferings.length === 0 ? (
                  <p className="font-ui text-xs text-[var(--text-muted)]">
                    Keine Angebote im gewählten Typ-Filter.
                  </p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {filteredOfferings.map((off) => {
                      const availableNow =
                        supFounded &&
                        off.availableFromYear <= currentYear &&
                        (off.availableUntilYear === undefined ||
                          off.availableUntilYear >= currentYear);

                      const alreadyOwned = playerCompany.components.some(
                        (c) =>
                          c.isSupplierPart &&
                          c.supplierId === supplier.id &&
                          c.offeringId === off.offeringId
                      );
                      const alreadyQueued = pendingCommands.some(
                        (c) =>
                          c.type === 'buySupplierComponent' &&
                          c.payload.supplierId === supplier.id &&
                          c.payload.offeringId === off.offeringId
                      );

                      const typeBadge =
                        off.componentType === 'engine'
                          ? 'Motor'
                          : off.componentType === 'transmission'
                            ? 'Getriebe'
                            : off.componentType === 'chassis'
                              ? 'Fahrgestell'
                              : 'Ausstattung';

                      return (
                        <div
                          key={off.offeringId}
                          className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0 flex-1">
                              <div className="font-display text-sm font-bold text-[var(--text-primary)]">
                                {off.name}
                              </div>
                              <div className="font-ui mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
                                <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-semibold text-[var(--text-primary)]">
                                  {typeBadge}
                                </span>
                                <span>Ab {off.availableFromYear}</span>
                                <span className="font-mono-num font-bold text-[var(--accent-text)]">
                                  {formatCurrency(off.unitPriceUsd)} pro Auto
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex flex-wrap gap-1 text-[10px] font-ui">
                            {Object.entries(off.baseStats).map(([k, v]) => (
                              <span
                                key={k}
                                className="font-mono-num rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 font-semibold text-[var(--text-secondary)]"
                              >
                                {formatStatLabel(k)}: +{v}
                              </span>
                            ))}
                            {off.grantedComplianceTags.map((tag) => (
                              <span
                                key={tag}
                                className="rounded border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-1.5 py-0.5 font-semibold text-[var(--status-green-text)]"
                              >
                                {formatComplianceTag(tag)}
                              </span>
                            ))}
                          </div>

                          {off.componentType === 'subsystem_kit' && (
                            <p className="font-ui text-[11px] text-[var(--text-muted)]">
                              Dieses Paket können Sie auch beim Entwerfen eines Modells auswählen.
                            </p>
                          )}

                          <button
                            type="button"
                            disabled={!availableNow || alreadyQueued}
                            onClick={() =>
                              queueCommand({
                                type: 'buySupplierComponent',
                                payload: {
                                  supplierId: supplier.id,
                                  offeringId: off.offeringId,
                                },
                              })
                            }
                            className={`era-btn w-full text-xs ${
                              alreadyOwned || alreadyQueued
                                ? 'era-btn-secondary'
                                : 'era-btn-primary'
                            }`}
                          >
                            {!availableNow ? (
                              <>
                                <Lock className="h-3.5 w-3.5" />
                                <span>Verfügbar ab {off.availableFromYear}</span>
                              </>
                            ) : alreadyQueued ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5 text-[var(--status-green-text)]" />
                                <span>Kauf vorgemerkt</span>
                              </>
                            ) : alreadyOwned ? (
                              <>
                                <Plus className="h-3.5 w-3.5" />
                                <span>Im Bestand · Weiteres Paket kaufen</span>
                              </>
                            ) : (
                              <>
                                <ShoppingBag className="h-3.5 w-3.5" />
                                <span>Sofort einkaufen</span>
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </EraCard>
            );
          })}
        </div>
      )}

      {/* ==================== SUB-TAB 4: TECHNIK & PATENTE ==================== */}
      {rdSubTab === 'patents' && (
        <div className="flex flex-col gap-3">
          {/* F&E Budget */}
          <EraCard
            title="Technik & Patente · Entwicklungsbudget"
            subtitle="Steuert das Forschungstempo für Technologien, Bauteile und Fahrzeugmodelle"
            headerRight={<FlaskConical className="h-4 w-4 text-[var(--accent-text)]" />}
          >
            <div className="flex flex-col gap-2.5">
              <SliderField
                label="Geld für Entwicklung pro Quartal"
                value={rdBudgetDraft}
                min={0}
                max={Math.max(25000, playerCompany.rdBudgetUsd * 2)}
                step={250}
                onChange={setRdBudgetDraft}
                formatValue={(v) => formatCurrency(v)}
                leftLabel="$0, alles steht"
                rightLabel={formatCurrency(Math.max(25000, playerCompany.rdBudgetUsd * 2))}
                hint={`Geschätzte Forschungsleistung: ca. ${estimatedRdPointsPerQ} Entwicklungspunkte pro Quartal`}
              />

              <button
                type="button"
                disabled={rdBudgetDraft === queuedBudgets.rdBudgetUsd}
                onClick={() =>
                  queueCommand({
                    type: 'setBudgets',
                    payload: {
                      rdBudgetUsd: rdBudgetDraft,
                      marketingBudgetUsd: queuedBudgets.marketingBudgetUsd,
                      marketingFocus: queuedBudgets.marketingFocus,
                    },
                  })
                }
                className="era-btn era-btn-primary w-full text-xs"
              >
                <Check className="h-4 w-4" />
                <span>
                  {rdBudgetDraft === queuedBudgets.rdBudgetUsd
                    ? `Aktuelles Entwicklungsbudget: ${formatCurrency(queuedBudgets.rdBudgetUsd)} pro Quartal`
                    : `Neues Entwicklungsbudget (${formatCurrency(rdBudgetDraft)} pro Quartal) vormerken`}
                </span>
              </button>
            </div>
          </EraCard>

          {/* Aktives Technologie-Projekt */}
          {(playerCompany.activeTechProject || queuedTechCmd) && (
            <EraCard
              title="Aktive Technologieforschung"
              variant="accent"
              headerRight={<Clock className="h-4 w-4 text-[var(--accent-text)]" />}
            >
              {queuedTechCmd && queuedTechCmd.type === 'startTechResearch' ? (
                <div className="font-ui text-xs text-[var(--text-primary)]">
                  Vorgemerkt für Quartalsstart:{' '}
                  <strong>
                    {TECH_MAP.get(queuedTechCmd.payload.techId)?.name ??
                      queuedTechCmd.payload.techId}
                  </strong>
                </div>
              ) : (
                playerCompany.activeTechProject && (
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-display font-bold text-[var(--text-primary)]">
                        {TECH_MAP.get(playerCompany.activeTechProject.techId)?.name ??
                          playerCompany.activeTechProject.techId}
                      </span>
                      <span className="font-mono-num font-bold text-[var(--accent-text)]">
                        {Math.round(playerCompany.activeTechProject.progressPoints)} /{' '}
                        {playerCompany.activeTechProject.requiredPoints} Pkt.
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              (playerCompany.activeTechProject.progressPoints /
                                Math.max(1, playerCompany.activeTechProject.requiredPoints)) *
                                100
                            )
                          )}%`,
                          backgroundColor: 'var(--accent-primary)',
                        }}
                        className="h-full rounded-full"
                      />
                    </div>
                  </div>
                )
              )}
            </EraCard>
          )}

          {/* Grafischer Forschungsbaum */}
          <TechTreeCanvas
            gameState={gameState}
            estimatedRdPointsPerQ={estimatedRdPointsPerQ}
          />

          {/* Eigene Patente */}
          <EraCard
            title={`Eigene Patente (${ownedPatents.length})`}
            subtitle="Verwalten Sie Exklusivität oder verdienen Sie Lizenzgebühren von Wettbewerbern"
            headerRight={<Award className="h-4 w-4 text-[var(--accent-text)]" />}
          >
            {ownedPatents.length > 0 && (
              <div className="mb-3 overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[#F5EFE4]">
                <img
                  src={`${import.meta.env.BASE_URL}events/patent_certificate.webp`}
                  alt="Patenturkunde & Schutzrechte"
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                  className="mx-auto block h-auto max-h-40 w-full object-contain"
                />
              </div>
            )}
            {ownedPatents.length === 0 ? (
              <p className="font-ui text-xs text-[var(--text-muted)]">
                Noch keine aktiven eigenen Patente. Erstentwickler patentierbarer Technologien erhalten automatisch Schutzrechte ({currentEra.patentDurationQuarters} Quartale).
              </p>
            ) : (
              <div className="flex flex-col gap-3">
                {ownedPatents.map((patent) => {
                  const tech = TECH_MAP.get(patent.techId);
                  const draft = patentPolicyDrafts[patent.techId] ?? {
                    policy: patent.policy,
                    royalty: patent.royaltyPerUnitUsd,
                  };
                  const remainingQ =
                    patent.expiresQuarter - gameState.date.totalQuartersElapsed;

                  return (
                    <div
                      key={patent.techId}
                      className="flex flex-col gap-2.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-display text-sm font-bold text-[var(--text-primary)]">
                            {tech?.name ?? patent.techId}
                          </div>
                          <div className="font-ui text-[11px] text-[var(--text-muted)]">
                            Läuft noch {remainingQ} Quartale · {patent.licenseeCompanyIds.length} Lizenznehmer
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-1">
                        {(
                          [
                            { id: 'exclusive', label: 'Exklusiv' },
                            { id: 'open_license', label: 'Offene Lizenz' },
                            { id: 'regional_exclusive', label: 'Regional' },
                          ] as const
                        ).map((opt) => {
                          const active = draft.policy === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() =>
                                setPatentPolicyDrafts((prev) => ({
                                  ...prev,
                                  [patent.techId]: { ...draft, policy: opt.id },
                                }))
                              }
                              className={`min-h-[44px] rounded-[var(--radius-control)] border px-1.5 text-[11px] font-ui font-semibold cursor-pointer ${
                                active
                                  ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                                  : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>

                      {draft.policy !== 'exclusive' && (
                        <SliderField
                          label="Stückgebühr pro Fahrzeug"
                          value={draft.royalty}
                          min={0}
                          max={120}
                          step={2}
                          onChange={(val) =>
                            setPatentPolicyDrafts((prev) => ({
                              ...prev,
                              [patent.techId]: { ...draft, royalty: val },
                            }))
                          }
                          formatValue={(v) => `${formatCurrency(v)} pro Auto`}
                        />
                      )}

                      <button
                        type="button"
                        onClick={() =>
                          queueCommand({
                            type: 'setPatentPolicy',
                            payload: {
                              techId: patent.techId,
                              policy: draft.policy,
                              royaltyPerUnitUsd:
                                draft.policy === 'exclusive' ? 0 : draft.royalty,
                            },
                          })
                        }
                        className="era-btn era-btn-primary w-full text-xs"
                      >
                        <Tag className="h-3.5 w-3.5" />
                        <span>Patent-Richtlinie vormerken</span>
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </EraCard>

          {/* KI-Patente lizenzieren */}
          {aiPatents.length > 0 && (
            <EraCard
              collapsible
              title={`Patente der Rivalen (${aiPatents.length})`}
              subtitle="Technik gegen Gebühr nutzen, statt sie selbst zu erforschen"
            >
              <div className="flex flex-col gap-2">
                {aiPatents.map((patent) => {
                  const tech = TECH_MAP.get(patent.techId);
                  const ownerMfr = MANUFACTURER_MAP.get(patent.ownerCompanyId);
                  const ownerCompany = gameState.aiCompanies.find(
                    (c) => c.id === patent.ownerCompanyId
                  );
                  const ownerName = resolveMfr(
                    patent.ownerCompanyId,
                    ownerCompany?.name ?? ownerMfr?.defaultName ?? patent.ownerCompanyId
                  );
                  const alreadyUnlocked = playerCompany.unlockedTechIds.includes(
                    patent.techId
                  );
                  const alreadyQueued = pendingCommands.some(
                    (c) =>
                      c.type === 'licensePatent' && c.payload.techId === patent.techId
                  );
                  const blockedRegional =
                    patent.policy === 'regional_exclusive' &&
                    ownerCompany?.homeRegionId === playerCompany.homeRegionId;
                  const isExclusive = patent.policy === 'exclusive';
                  const feeUsd = computePatentLicenseFeeUsd(tech);
                  const missingTechs = getMissingPrerequisites(
                    tech,
                    playerCompany.unlockedTechIds,
                    STATIC_DATASET
                  );
                  const tooExpensive = playerCompany.cashUsd < feeUsd;
                  const canLicense =
                    !alreadyUnlocked &&
                    !alreadyQueued &&
                    !isExclusive &&
                    !blockedRegional &&
                    missingTechs.length === 0 &&
                    !tooExpensive;

                  return (
                    <div
                      key={patent.techId}
                      className="flex flex-col gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="font-display font-bold text-[var(--text-primary)]">
                            {tech?.name ?? patent.techId}
                          </div>
                          <div className="font-ui text-[11px] text-[var(--text-muted)]">
                            Inhaber: {ownerName} · Gebühr:{' '}
                            {isExclusive
                              ? 'Keine Vergabe'
                              : `${formatCurrency(feeUsd)} einmalig, dann ${formatCurrency(patent.royaltyPerUnitUsd)} pro Auto`}
                          </div>
                        </div>
                        <TrafficBadge
                          size="sm"
                          status={
                            alreadyUnlocked
                              ? 'green'
                              : isExclusive || blockedRegional
                                ? 'red'
                                : 'yellow'
                          }
                          label={
                            alreadyUnlocked
                              ? 'Frei'
                              : isExclusive
                                ? 'Exklusiv'
                                : blockedRegional
                                  ? 'Regional gesperrt'
                                  : 'Lizenzierbar'
                          }
                        />
                      </div>

                      {!alreadyUnlocked && (
                        <button
                          type="button"
                          disabled={!canLicense}
                          onClick={() =>
                            queueCommand({
                              type: 'licensePatent',
                              payload: { techId: patent.techId },
                            })
                          }
                          className="era-btn era-btn-secondary w-full text-xs"
                        >
                          {alreadyQueued
                            ? 'Lizenz vorgemerkt'
                            : isExclusive
                              ? 'Vom Inhaber exklusiv gesperrt'
                              : blockedRegional
                                ? 'Im Heimatmarkt des Inhabers gesperrt'
                                : missingTechs.length > 0
                                  ? `Zuerst erforschen: ${missingTechs.join(', ')}`
                                  : tooExpensive
                                    ? `Zu teuer (${formatCurrency(feeUsd)})`
                                    : `Lizenz für ${formatCurrency(feeUsd)} kaufen`}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </EraCard>
          )}
        </div>
      )}

      {/* ==================== BOTTOM SHEET 1: KOMPONENTEN-BAUKASTEN ==================== */}
      <BottomSheet
        open={compSheetOpen}
        onOpenChange={setCompSheetOpen}
        title={
          compType === 'engine'
            ? 'Motor entwerfen'
            : compType === 'transmission'
              ? 'Getriebe entwerfen'
              : 'Fahrgestell entwerfen'
        }
        subtitle="Werte ändern sich sofort mit"
        footer={
          <button
            type="button"
            onClick={handleQueueComponent}
            className="era-btn era-btn-primary w-full min-h-[48px]"
          >
            <Hammer className="h-4 w-4" />
            <span>Entwicklung starten</span>
          </button>
        }
      >
        <div className="flex flex-col gap-3.5">
          {/* Fixierter Live-Vorschau-Header */}
          {(() => {
            const liveEng =
              compType === 'engine'
                ? compPreview?.engineMetrics ??
                  computeEngineEngineering(engineSpec, currentEra, playerCompany.unlockedTechIds)
                : null;
            const liveTrans =
              compType === 'transmission'
                ? compPreview?.transmissionMetrics ?? computeTransmissionEngineering(transSpec)
                : null;
            const liveChas =
              compType === 'chassis'
                ? compPreview?.chassisMetrics ?? computeChassisEngineering(chassisSpec)
                : null;

            return (
              <div
                style={{
                  backgroundColor: 'var(--bg-elevated)',
                  borderColor: 'var(--border-primary)',
                }}
                className="sticky -top-3.5 z-20 -mx-4 border-b px-4 py-2.5 shadow-xs"
              >
                <div className="grid grid-cols-4 gap-1.5 text-center">
                  <div className="rounded bg-[var(--bg-surface)] p-1.5 border border-[var(--border-subtle)]">
                    <div className="font-ui text-[10px] text-[var(--text-muted)]">Kosten</div>
                    <div className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
                      {formatCurrency(compPreview?.unitCostUsd ?? 0)}
                    </div>
                  </div>
                  <div className="rounded bg-[var(--bg-surface)] p-1.5 border border-[var(--border-subtle)]">
                    <div className="font-ui text-[10px] text-[var(--text-muted)]">Gewicht</div>
                    <div className="font-mono-num text-xs font-bold text-[var(--text-primary)]">
                      {compPreview?.weightKg ?? 0} kg
                    </div>
                  </div>
                  <div className="rounded bg-[var(--bg-surface)] p-1.5 border border-[var(--border-subtle)]">
                    <div className="font-ui text-[10px] text-[var(--text-muted)]">
                      {compType === 'engine'
                        ? 'Leistung'
                        : compType === 'transmission'
                          ? 'Verträgt'
                          : 'Motorraum'}
                    </div>
                    <div className="font-mono-num text-xs font-bold text-[var(--accent-text)] truncate">
                      {liveEng
                        ? `${liveEng.horsepowerPs} PS`
                        : liveTrans
                          ? `${liveTrans.effectiveMaxTorqueNm} Nm`
                          : liveChas
                            ? `Größe ${liveChas.baySizeClass} · ${liveChas.maxEngineWeightKg}kg`
                            : '—'}
                    </div>
                  </div>
                  <div className="rounded bg-[var(--bg-surface)] p-1.5 border border-[var(--border-subtle)]">
                    <div className="font-ui text-[10px] text-[var(--text-muted)]">
                      {compType === 'engine' ? 'Hubraum' : 'Aufwand'}
                    </div>
                    <div className="font-mono-num text-xs font-bold text-[var(--text-primary)] truncate">
                      {liveEng
                        ? `${liveEng.displacementCc} ccm`
                        : `${compPreview?.rdRequiredPoints ?? 0} Pkt.`}
                    </div>
                  </div>
                </div>

                {compPreview && (
                  <div className="mt-1.5 space-y-1">
                    <div className="font-ui text-center text-[10px] font-semibold text-[var(--text-muted)]">
                      So viel trägt dieses Teil zum fertigen Auto bei:
                    </div>
                    <div className="flex flex-wrap justify-center gap-1 text-[10px] font-mono-num">
                      {Object.entries(compPreview.stats).map(([k, v]) => {
                        const pct =
                          compPreview.eraRatingImpactPct?.[k as keyof VehicleAttributes];
                        return (
                          <span
                            key={k}
                            className="rounded border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-semibold text-[var(--text-secondary)]"
                          >
                            {formatStatLabel(k)}: +{v}
                            {pct !== undefined ? ` (~${pct}%)` : ''}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {(() => {
            const compImgFile =
              compType === 'chassis'
                ? chassisSpec.frameType === 'unibody'
                  ? 'components/chassis_unibody.webp'
                  : 'components/chassis_ladder.webp'
                : compType === 'transmission'
                  ? 'components/transmission_gearbox.webp'
                  : engineSpec.cylinders >= 8
                    ? 'components/engine_v8_luxury.webp'
                    : engineSpec.cylinders >= 6
                      ? 'components/engine_multi_ohv.webp'
                      : 'components/engine_inline_sv.webp';
            // The painting shows a big engine: small ones get a drawing with the right cylinder count
            if (compType === 'engine' && engineSpec.cylinders < 4) {
              return (
                <div className="overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[#F5EFE4]">
                  <EngineDrawing spec={engineSpec} />
                </div>
              );
            }
            return (
              <div
                key={compImgFile}
                className="overflow-hidden rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[#F5EFE4]"
              >
                <img
                  src={`${import.meta.env.BASE_URL}${compImgFile}`}
                  alt={`Bauteil-Illustration ${compName}`}
                  loading="lazy"
                  onError={(e) => {
                    if (e.currentTarget.parentElement) {
                      e.currentTarget.parentElement.style.display = 'none';
                    }
                  }}
                  className="mx-auto block h-auto max-h-48 w-full object-contain sm:max-h-56"
                />
              </div>
            );
          })()}

          {/* Bauteilname */}
          <div>
            <label
              htmlFor="comp-name-input"
              className="font-ui block text-xs font-semibold text-[var(--text-primary)]"
            >
              Bezeichnung
            </label>
            <input
              id="comp-name-input"
              type="text"
              maxLength={40}
              value={compName}
              onChange={(e) => setCompName(e.target.value)}
              className="font-ui mt-1 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
            />
          </div>

          {/* MOTOR-BAUKASTEN */}
          {compType === 'engine' && (() => {
            const engMetrics =
              compPreview?.engineMetrics ??
              computeEngineEngineering(engineSpec, currentEra, playerCompany.unlockedTechIds);
            const layoutInfo = ENGINE_LAYOUT_PROFILES[engineSpec.layout];
            return (
              <div className="flex flex-col gap-3">
                <div>
                  <div className="font-ui mb-1 flex items-center justify-between text-xs font-semibold text-[var(--text-primary)]">
                    <span>Zylinderzahl</span>
                    {companyCaps && companyCaps.unlockedCylinders.length < 5 && (
                      <span className="font-ui text-[10px] text-[var(--accent-text)]">
                        Mehr Zylinder unter „Kompetenz“
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {([1, 2, 4, 6, 8] as const).map((cyl) => {
                      const unlocked = companyCaps
                        ? companyCaps.unlockedCylinders.includes(cyl)
                        : true;
                      return (
                        <button
                          key={cyl}
                          type="button"
                          disabled={!unlocked}
                          title={!unlocked ? 'Im Tab „Kompetenz“ (Motorenbau & Antrieb) freischalten' : undefined}
                          onClick={() =>
                            setEngineSpec((s) => ({ ...s, cylinders: cyl }))
                          }
                          className={`flex min-h-[44px] items-center justify-center gap-0.5 rounded-[var(--radius-control)] border font-mono-num text-xs font-bold cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                            engineSpec.cylinders === cyl && unlocked
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                          }`}
                        >
                          {!unlocked && <Lock className="h-3 w-3 shrink-0" />}
                          <span>{cyl} Zyl.</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="font-ui mb-1 text-xs font-semibold text-[var(--text-primary)]">
                    Bauform
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'inline', label: 'Reihe' },
                        { id: 'v', label: 'V-Motor' },
                        { id: 'boxer', label: 'Boxer' },
                      ] as const
                    ).map((lay) => {
                      const unlocked = companyCaps
                        ? companyCaps.unlockedLayouts.includes(lay.id)
                        : true;
                      return (
                        <button
                          key={lay.id}
                          type="button"
                          disabled={!unlocked}
                          title={!unlocked ? 'Benötigt: Sechszylinder-Massenausgleich' : undefined}
                          onClick={() =>
                            setEngineSpec((s) => ({ ...s, layout: lay.id }))
                          }
                          className={`flex min-h-[44px] items-center justify-center gap-1 rounded-[var(--radius-control)] border font-ui text-xs font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                            engineSpec.layout === lay.id && unlocked
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                          }`}
                        >
                          {!unlocked && <Lock className="h-3 w-3 shrink-0" />}
                          <span>{lay.label}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Bauform-Steckbrief */}
                  <div className="mt-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 text-[11px] font-ui space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-bold text-[var(--text-primary)]">
                        {layoutInfo.label} · {layoutInfo.shortTag}
                      </span>
                      <span className="font-mono-num rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-text)]">
                        Block {engMetrics.blockSizeClass}: {engMetrics.blockLengthCm} cm lang × {engMetrics.blockWidthCm} cm breit
                      </span>
                    </div>
                    <p className="text-[var(--text-secondary)] leading-snug">
                      {layoutInfo.description}
                    </p>
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="font-semibold text-[var(--text-muted)]">Ideal für:</span>
                      {layoutInfo.idealSegmentLabels.map((seg) => (
                        <span
                          key={seg}
                          className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-primary)]"
                        >
                          {seg}
                        </span>
                      ))}
                    </div>
                    <div className="grid grid-cols-1 gap-1 pt-0.5 sm:grid-cols-2 text-[10px]">
                      <div className="text-[var(--status-green-text)]">
                        {layoutInfo.pros.map((p) => (
                          <div key={p}>+ {p}</div>
                        ))}
                      </div>
                      <div className="text-[var(--status-yellow-text)]">
                        {layoutInfo.cons.map((c) => (
                          <div key={c}>− {c}</div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>

                <SliderField
                  label="Zylinderbohrung (Kolbendurchmesser)"
                  value={engineSpec.boreMm}
                  min={45}
                  max={150}
                  step={1}
                  unit=" mm"
                  onChange={(boreMm) => setEngineSpec((s) => ({ ...s, boreMm }))}
                  leftLabel="Schmal (spart Steuer)"
                  rightLabel="Große Bohrung (Drehzahl)"
                />

                <SliderField
                  label="Kolbenhub (Zylinderhöhe)"
                  value={engineSpec.strokeMm}
                  min={50}
                  max={160}
                  step={1}
                  unit=" mm"
                  onChange={(strokeMm) => setEngineSpec((s) => ({ ...s, strokeMm }))}
                  leftLabel="Kurzhuber (Drehzahl & PS)"
                  rightLabel="Langhuber (Drehmoment & Nm)"
                />

                {/* Live Hubraum-, Leistungs- & Drehmoment-Box (reagiert auf Bohrung UND Hub!) */}
                <div className="rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[var(--accent-soft)] p-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 font-mono-num">
                    <div>
                      <div className="font-ui text-[10px] text-[var(--text-muted)]">Hubraum</div>
                      <div className="font-bold text-[var(--text-primary)]">
                        {formatNumber(engMetrics.displacementCc)} ccm ({engMetrics.displacementLiters.toFixed(2).replace('.', ',')} L)
                      </div>
                    </div>
                    <div>
                      <div className="font-ui text-[10px] text-[var(--text-muted)]">Nennleistung</div>
                      <div className="font-bold text-[var(--accent-text)]">
                        {engMetrics.horsepowerPs} PS ({engMetrics.maxRpm} U/min)
                      </div>
                    </div>
                    <div>
                      <div className="font-ui text-[10px] text-[var(--text-muted)]">Drehmoment</div>
                      <div className="font-bold text-[var(--text-primary)]">
                        {engMetrics.torqueNm} Nm
                      </div>
                    </div>
                    <div>
                      <div className="font-ui text-[10px] text-[var(--text-muted)]">Steuer-PS</div>
                      <div className="font-bold text-[var(--text-primary)]">
                        {computeRacHorsepower(engineSpec.cylinders, engineSpec.boreMm).toFixed(1)} Steuer-PS
                      </div>
                    </div>
                  </div>
                  <div className="mt-1.5 font-ui text-[11px] text-[var(--text-secondary)]">
                    <strong>Charakteristik:</strong> Hub/Bohrung {engMetrics.strokeToBoreRatio.toFixed(2).replace('.', ',')} — {engMetrics.strokeCharacterLabel}. In Großbritannien kosten ab 1910 mehr als 12 Steuer-PS eine Abgabe. Getriebe im Modell sollte mind. <strong>{engMetrics.torqueNm} Nm</strong> verkraften.
                  </div>
                </div>

                <div>
                  <div className="font-ui mb-1 text-xs font-semibold text-[var(--text-primary)]">
                    Ventiltrieb
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'sv', label: 'Stehend (SV)' },
                        { id: 'ohv', label: 'OHV' },
                        { id: 'ohc', label: 'OHC' },
                      ] as const
                    ).map((vt) => {
                      const unlocked = companyCaps
                        ? companyCaps.unlockedValvetrains.includes(vt.id)
                        : true;
                      return (
                        <button
                          key={vt.id}
                          type="button"
                          disabled={!unlocked}
                          title={!unlocked ? 'Im Tab „Kompetenz“ oder per Technologie freischalten' : undefined}
                          onClick={() =>
                            setEngineSpec((s) => ({ ...s, valvetrain: vt.id }))
                          }
                          className={`flex min-h-[44px] items-center justify-center gap-1 rounded-[var(--radius-control)] border font-ui text-xs font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                            engineSpec.valvetrain === vt.id && unlocked
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                          }`}
                        >
                          {!unlocked && <Lock className="h-3 w-3 shrink-0" />}
                          <span>{vt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <div className="font-ui mb-1 text-xs font-semibold text-[var(--text-primary)]">
                      Kühlung
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          { id: 'air', label: 'Luft', hint: '' },
                          {
                            id: 'water',
                            label: 'Wasser',
                            hint: 'Benötigt Forschung: Wabenkühler & Wasserumlaufkühlung (ab 1900 erforschbar)',
                          },
                        ] as const
                      ).map((cool) => {
                        const unlocked = companyCaps
                          ? companyCaps.unlockedCoolings.includes(cool.id)
                          : true;
                        return (
                          <button
                            key={cool.id}
                            type="button"
                            disabled={!unlocked}
                            title={!unlocked ? cool.hint : undefined}
                            onClick={() =>
                              setEngineSpec((s) => ({ ...s, cooling: cool.id }))
                            }
                            className={`flex min-h-[44px] items-center justify-center gap-1 rounded-[var(--radius-control)] border font-ui text-xs font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                              engineSpec.cooling === cool.id && unlocked
                                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                            }`}
                          >
                            {!unlocked && <Lock className="h-3 w-3 shrink-0" />}
                            <span>{cool.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="font-ui mb-1 flex items-center justify-between gap-1 text-xs font-semibold text-[var(--text-primary)]">
                      <span>Zündung</span>
                      {playerCompany.unlockedTechIds.includes('tech_magneto_ignition') && (
                        <span className="font-ui text-[10px] font-semibold text-[var(--status-green-text)]">
                          Hochspannung aktiv
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-2 gap-1">
                      {(
                        [
                          { id: 'magneto', label: 'Magnet', hint: '' },
                          {
                            id: 'battery_coil',
                            label: 'Spule',
                            hint: 'Benötigt Forschung: Elektrischer Anlasser (ab 1908 erforschbar)',
                          },
                        ] as const
                      ).map((ign) => {
                        const unlocked = companyCaps
                          ? companyCaps.unlockedIgnitions.includes(ign.id)
                          : true;
                        return (
                          <button
                            key={ign.id}
                            type="button"
                            disabled={!unlocked}
                            title={!unlocked ? ign.hint : undefined}
                            onClick={() =>
                              setEngineSpec((s) => ({ ...s, ignition: ign.id }))
                            }
                            className={`flex min-h-[44px] items-center justify-center gap-1 rounded-[var(--radius-control)] border font-ui text-xs font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                              engineSpec.ignition === ign.id && unlocked
                                ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                            }`}
                          >
                            {!unlocked && <Lock className="h-3 w-3 shrink-0" />}
                            <span>{ign.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {playerCompany.unlockedTechIds.includes('tech_small_bore_long_stroke') &&
                  engineSpec.strokeMm / Math.max(1, engineSpec.boreMm) >= 1.2 && (
                    <div className="rounded-[var(--radius-control)] border border-[var(--status-green-border)] bg-[var(--status-green-bg)] px-2.5 py-1.5 font-ui text-[11px] font-semibold text-[var(--status-green-text)]">
                      Langhuber-Steueroptimierung aktiv (+Effizienz, +Zuverlässigkeit & Steuervorteil)
                    </div>
                  )}

                {(() => {
                  const starterUnlocked = companyCaps
                    ? companyCaps.unlockedElectricStarter
                    : true;
                  const highCompUnlocked = companyCaps
                    ? companyCaps.unlockedHighCompression
                    : true;
                  const superchargerUnlocked = companyCaps
                    ? companyCaps.unlockedSupercharger
                    : true;
                  return (
                    <div className="flex flex-col gap-1.5">
                      <label
                        title={
                          !starterUnlocked
                            ? 'Benötigt Forschung: Elektrischer Anlasser (ab 1908 erforschbar)'
                            : undefined
                        }
                        className={`flex min-h-[44px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs ${
                          starterUnlocked ? 'cursor-pointer' : 'cursor-not-allowed opacity-55'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 font-ui font-semibold text-[var(--text-primary)]">
                          {!starterUnlocked && <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />}
                          <span>
                            Elektrischer Anlasser (E-Starter)
                            {!starterUnlocked && (
                              <span className="ml-1 font-normal text-[10px] text-[var(--text-muted)]">
                                (Forschung benötigt)
                              </span>
                            )}
                          </span>
                        </span>
                        <input
                          type="checkbox"
                          disabled={!starterUnlocked}
                          checked={starterUnlocked && engineSpec.hasElectricStarter}
                          onChange={(e) =>
                            setEngineSpec((s) => ({
                              ...s,
                              hasElectricStarter: e.target.checked,
                            }))
                          }
                          className="h-5 w-5 accent-[var(--accent-primary)] cursor-pointer disabled:cursor-not-allowed"
                        />
                      </label>

                      <label
                        title={
                          !highCompUnlocked
                            ? 'Benötigt Forschung: Hochverdichtender Zylinderkopf (ab 1919 erforschbar)'
                            : undefined
                        }
                        className={`flex min-h-[44px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs ${
                          highCompUnlocked ? 'cursor-pointer' : 'cursor-not-allowed opacity-55'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 font-ui font-semibold text-[var(--text-primary)]">
                          {!highCompUnlocked && <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />}
                          <span>
                            Hochverdichtender Zylinderkopf (+10 % PS, +Effizienz, +$22)
                            {!highCompUnlocked && (
                              <span className="ml-1 font-normal text-[10px] text-[var(--text-muted)]">
                                (ab 1919 erforschbar)
                              </span>
                            )}
                          </span>
                        </span>
                        <input
                          type="checkbox"
                          disabled={!highCompUnlocked}
                          checked={highCompUnlocked && Boolean(engineSpec.hasHighCompression)}
                          onChange={(e) =>
                            setEngineSpec((s) => ({
                              ...s,
                              hasHighCompression: e.target.checked,
                            }))
                          }
                          className="h-5 w-5 accent-[var(--accent-primary)] cursor-pointer disabled:cursor-not-allowed"
                        />
                      </label>

                      <label
                        title={
                          !superchargerUnlocked
                            ? 'Benötigt Forschung: Mechanischer Kompressor (ab 1921 erforschbar)'
                            : undefined
                        }
                        className={`flex min-h-[44px] items-center justify-between gap-2 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs ${
                          superchargerUnlocked ? 'cursor-pointer' : 'cursor-not-allowed opacity-55'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 font-ui font-semibold text-[var(--text-primary)]">
                          {!superchargerUnlocked && <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />}
                          <span>
                            Mechanischer Kompressor (+24 % PS, +20 % Nm, +18 kg, +$75)
                            {!superchargerUnlocked && (
                              <span className="ml-1 font-normal text-[10px] text-[var(--text-muted)]">
                                (ab 1921 erforschbar)
                              </span>
                            )}
                          </span>
                        </span>
                        <input
                          type="checkbox"
                          disabled={!superchargerUnlocked}
                          checked={superchargerUnlocked && Boolean(engineSpec.hasSupercharger)}
                          onChange={(e) =>
                            setEngineSpec((s) => ({
                              ...s,
                              hasSupercharger: e.target.checked,
                            }))
                          }
                          className="h-5 w-5 accent-[var(--accent-primary)] cursor-pointer disabled:cursor-not-allowed"
                        />
                      </label>
                    </div>
                  );
                })()}

                <SliderField
                  label="Leistungs-Fokus"
                  value={engineSpec.powerFocus}
                  min={0}
                  max={100}
                  onChange={(powerFocus) => setEngineSpec((s) => ({ ...s, powerFocus }))}
                  leftLabel="Sparsam & langlebig"
                  rightLabel="Maximale PS (+Verschleiß)"
                />
                <SliderField
                  label="Haltbarkeits-Fokus"
                  value={engineSpec.durabilityFocus}
                  min={0}
                  max={100}
                  onChange={(durabilityFocus) =>
                    setEngineSpec((s) => ({ ...s, durabilityFocus }))
                  }
                  leftLabel="Leichtbau"
                  rightLabel="Massiver Guss (+Gewicht)"
                />
                <SliderField
                  label="Kostensenkungs-Fokus"
                  value={engineSpec.costFocus}
                  min={0}
                  max={100}
                  onChange={(costFocus) => setEngineSpec((s) => ({ ...s, costFocus }))}
                  leftLabel="Präzisionsfertigung"
                  rightLabel="Serien-Sparbau"
                />
              </div>
            );
          })()}

          {/* GETRIEBE-BAUKASTEN */}
          {compType === 'transmission' && (() => {
            const tm =
              compPreview?.transmissionMetrics ?? computeTransmissionEngineering(transSpec);
            return (
              <div className="flex flex-col gap-3">
                <div>
                  <div className="font-ui mb-1 text-xs font-semibold text-[var(--text-primary)]">
                    Anzahl Gänge
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {([2, 3, 4] as const).map((g) => {
                      const unlocked = companyCaps
                        ? companyCaps.unlockedGears.includes(g)
                        : true;
                      const lockHint =
                        g === 3
                          ? 'Benötigt Forschung: 3-Gang-Schubradgetriebe (ab 1900 erforschbar)'
                          : 'Benötigt: Hochleistungs-Metallurgie oder Overdrive';
                      return (
                        <button
                          key={g}
                          type="button"
                          disabled={!unlocked}
                          title={!unlocked ? lockHint : undefined}
                          onClick={() => setTransSpec((s) => ({ ...s, gears: g }))}
                          className={`flex min-h-[44px] items-center justify-center gap-1 rounded-[var(--radius-control)] border font-mono-num text-xs font-bold cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                            transSpec.gears === g && unlocked
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                          }`}
                        >
                          {!unlocked && <Lock className="h-3 w-3 shrink-0" />}
                          <span>{g}-Gang</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="font-ui mb-1 text-xs font-semibold text-[var(--text-primary)]">
                    Getriebeart
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'sliding_mesh', label: 'Schubrad', hint: '' },
                        {
                          id: 'planetary',
                          label: 'Planeten',
                          hint: 'Benötigt Forschung: Planetengetriebe (ab 1905 erforschbar)',
                        },
                        {
                          id: 'synchromesh',
                          label: 'Synchron',
                          hint: 'Benötigt Forschung: Synchrongetriebe oder Kompetenz',
                        },
                      ] as const
                    ).map((st) => {
                      const unlocked = companyCaps
                        ? companyCaps.unlockedShiftTypes.includes(st.id)
                        : true;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          disabled={!unlocked}
                          title={!unlocked ? st.hint : undefined}
                          onClick={() => setTransSpec((s) => ({ ...s, shiftType: st.id }))}
                          className={`flex min-h-[44px] items-center justify-center gap-1 rounded-[var(--radius-control)] border font-ui text-xs font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                            transSpec.shiftType === st.id && unlocked
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                          }`}
                        >
                          {!unlocked && <Lock className="h-3 w-3 shrink-0" />}
                          <span>{st.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="font-ui mb-1 text-xs font-semibold text-[var(--text-primary)]">
                    Kraftübertragung
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'chain', label: 'Kette', hint: '' },
                        {
                          id: 'shaft_rwd',
                          label: 'Kardan (Heck)',
                          hint: 'Benötigt Forschung: Kardanwellenantrieb (ab 1901 erforschbar)',
                        },
                        {
                          id: 'fwd',
                          label: 'Frontantrieb',
                          hint: 'Benötigt Forschung: Frontantrieb (ab 1927 erforschbar)',
                        },
                      ] as const
                    ).map((dt) => {
                      const unlocked = companyCaps
                        ? companyCaps.unlockedDriveTypes.includes(dt.id)
                        : true;
                      return (
                        <button
                          key={dt.id}
                          type="button"
                          disabled={!unlocked}
                          title={!unlocked ? dt.hint : undefined}
                          onClick={() => setTransSpec((s) => ({ ...s, driveType: dt.id }))}
                          className={`flex min-h-[44px] items-center justify-center gap-1 rounded-[var(--radius-control)] border font-ui text-xs font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                            (transSpec.driveType ?? 'chain') === dt.id && unlocked
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                          }`}
                        >
                          {!unlocked && <Lock className="h-3 w-3 shrink-0" />}
                          <span>{dt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="mt-1 font-ui text-[11px] text-[var(--text-muted)]">
                    {(transSpec.driveType ?? 'chain') === 'chain'
                      ? 'Kettenantrieb: günstig und verträgt 12 % mehr Drehmoment, aber lauter und verschleißt schneller.'
                      : (transSpec.driveType ?? 'chain') === 'fwd'
                        ? 'Frontantrieb: spart Gewicht (-8 kg) & erhöht Traktion/Sicherheit, aber teurer in Bau & Entwicklung.'
                        : 'Kardanwelle (Heck): sauber, zuverlässig, komfortabel und erfüllt Kardan-Normen.'}
                  </p>
                </div>

                <SliderField
                  label="Drehmoment-Auslegung (Belastbarkeit)"
                  value={transSpec.torqueRatingNm ?? 150}
                  min={50}
                  max={450}
                  step={10}
                  unit=" Nm"
                  onChange={(torqueRatingNm) =>
                    setTransSpec((s) => ({ ...s, torqueRatingNm }))
                  }
                  leftLabel="Leicht (Kleinwagen)"
                  rightLabel="Schwerlast (V8 / LKW)"
                  hint={`Effektive Belastbarkeit: ${tm.effectiveMaxTorqueNm} Nm. Optimal für Motoren mit ${Math.round(tm.effectiveMaxTorqueNm * 0.55)}–${Math.round(tm.effectiveMaxTorqueNm * 0.95)} Nm.`}
                />

                <SliderField
                  label="Übersetzungs-Fokus"
                  value={transSpec.ratioFocus}
                  min={0}
                  max={100}
                  onChange={(ratioFocus) => setTransSpec((s) => ({ ...s, ratioFocus }))}
                  leftLabel="Anzug / Berg"
                  rightLabel="Reisetempo / Vmax"
                  hint={tm.ratioCharacterLabel}
                />
              </div>
            );
          })()}

          {/* CHASSIS-BAUKASTEN */}
          {compType === 'chassis' && (() => {
            const cm =
              compPreview?.chassisMetrics ?? computeChassisEngineering(chassisSpec);
            return (
              <div className="flex flex-col gap-3">
                {/* Live Motorraum- & Bremskapazitäts-Box */}
                <div className="rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[var(--accent-soft)] p-2.5 text-xs">
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 font-mono-num">
                    <div>
                      <div className="font-ui text-[10px] text-[var(--text-muted)]">Max. Motorblock</div>
                      <div className="font-bold text-[var(--text-primary)]">
                        {cm.maxEngineLengthCm}×{cm.maxEngineWidthCm} cm (Größe {cm.baySizeClass})
                      </div>
                    </div>
                    <div>
                      <div className="font-ui text-[10px] text-[var(--text-muted)]">Max. Motorgewicht</div>
                      <div className="font-bold text-[var(--accent-text)]">
                        bis {cm.maxEngineWeightKg} kg
                      </div>
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <div className="font-ui text-[10px] text-[var(--text-muted)]">Brems-Auslegung</div>
                      <div className="font-bold text-[var(--text-primary)]">
                        bis {formatNumber(cm.maxSafeVehicleWeightKg)} kg / {cm.maxSafeHorsepowerPs} PS
                      </div>
                    </div>
                  </div>
                  <div className="mt-1 font-ui text-[11px] text-[var(--text-secondary)]">
                    Radstand bestimmt die <strong>Motorlänge</strong> (Reihen-6/8 vs. kompakter V-Motor), Spurweite die <strong>Motorbreite</strong> (V- & Boxermotoren).
                  </div>
                </div>

                <div>
                  <div className="font-ui mb-1 text-xs font-semibold text-[var(--text-primary)]">
                    Rahmenbauweise
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'wood_ladder', label: 'Holz-Leiterrahmen', hint: '' },
                        {
                          id: 'steel_ladder',
                          label: 'Stahl-Leiterrahmen',
                          hint: 'Benötigt Forschung: Gepresster Stahl-Leiterrahmen (ab 1900 erforschbar)',
                        },
                        {
                          id: 'backbone',
                          label: 'Zentralrohrrahmen',
                          hint: 'Im Tab „Kompetenz“ (Fahrwerk & Design) freischalten',
                        },
                        {
                          id: 'unibody',
                          label: 'Selbsttragend',
                          hint: 'Benötigt Forschung: Selbsttragende Karosserie (ab 1931 erforschbar)',
                        },
                      ] as const
                    ).map((ft) => {
                      const unlocked = companyCaps
                        ? companyCaps.unlockedFrameTypes.includes(ft.id)
                        : true;
                      return (
                        <button
                          key={ft.id}
                          type="button"
                          disabled={!unlocked}
                          title={!unlocked ? ft.hint : undefined}
                          onClick={() =>
                            setChassisSpec((s) => ({ ...s, frameType: ft.id }))
                          }
                          className={`flex min-h-[44px] items-center justify-center gap-1 rounded-[var(--radius-control)] border font-ui text-xs font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                            chassisSpec.frameType === ft.id && unlocked
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                          }`}
                        >
                          {!unlocked && <Lock className="h-3 w-3 shrink-0" />}
                          <span>{ft.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <SliderField
                  label="Radstand (bestimmt max. Motorlänge)"
                  value={chassisSpec.wheelbaseMm}
                  min={1700}
                  max={4000}
                  step={50}
                  unit=" mm"
                  onChange={(wheelbaseMm) =>
                    setChassisSpec((s) => ({ ...s, wheelbaseMm }))
                  }
                  leftLabel="Kompakt & wendig"
                  rightLabel="Langer Komfort-Radstand"
                  hint={`Max. Motorblock-Länge: ${cm.maxEngineLengthCm} cm`}
                />

                <SliderField
                  label="Spurweite (bestimmt max. Motorbreite)"
                  value={chassisSpec.trackWidthMm ?? 1350}
                  min={1150}
                  max={1600}
                  step={25}
                  unit=" mm"
                  onChange={(trackWidthMm) =>
                    setChassisSpec((s) => ({ ...s, trackWidthMm }))
                  }
                  leftLabel="Schmal & sparsam"
                  rightLabel="Breit & kurvenstabil"
                  hint={`Max. Motorblock-Breite: ${cm.maxEngineWidthCm} cm (Boxer/V-Motoren brauchen ~54–74 cm)`}
                />

                <div>
                  <div className="font-ui mb-1 text-xs font-semibold text-[var(--text-primary)]">
                    Federung
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(
                      [
                        { id: 'leaf_solid', label: 'Blattfeder-Starrachse' },
                        { id: 'coil_independent', label: 'Einzelradaufhängung' },
                      ] as const
                    ).map((sp) => {
                      const unlocked = companyCaps
                        ? companyCaps.unlockedSuspensionTypes.includes(sp.id)
                        : true;
                      return (
                        <button
                          key={sp.id}
                          type="button"
                          disabled={!unlocked}
                          title={!unlocked ? 'Benötigt: Windkanal & Leichtbau-Struktur' : undefined}
                          onClick={() =>
                            setChassisSpec((s) => ({ ...s, suspensionType: sp.id }))
                          }
                          className={`flex min-h-[44px] items-center justify-center gap-1 rounded-[var(--radius-control)] border font-ui text-xs font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                            chassisSpec.suspensionType === sp.id && unlocked
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                          }`}
                        >
                          {!unlocked && <Lock className="h-3 w-3 shrink-0" />}
                          <span>{sp.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <SliderField
                  label="Federungs-Abstimmung"
                  value={chassisSpec.suspensionStiffness ?? 50}
                  min={0}
                  max={100}
                  step={5}
                  onChange={(suspensionStiffness) =>
                    setChassisSpec((s) => ({ ...s, suspensionStiffness }))
                  }
                  leftLabel="Weich (Komfort)"
                  rightLabel="Straff (Sport & Handling)"
                />

                <div>
                  <div className="font-ui mb-1 text-xs font-semibold text-[var(--text-primary)]">
                    Bremssystem
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                    {(
                      [
                        { id: 'rear_mechanical', label: 'Hinterrad mech.' },
                        { id: 'four_wheel_mechanical', label: 'Vierrad mech.' },
                        { id: 'four_wheel_hydraulic', label: 'Vierrad hydraulisch' },
                      ] as const
                    ).map((br) => {
                      const unlocked = companyCaps
                        ? companyCaps.unlockedBrakeTypes.includes(br.id)
                        : true;
                      return (
                        <button
                          key={br.id}
                          type="button"
                          disabled={!unlocked}
                          title={!unlocked ? 'Benötigt: Mehrkreis-Brems- & Fahrwerksdynamik' : undefined}
                          onClick={() =>
                            setChassisSpec((s) => ({ ...s, brakeType: br.id }))
                          }
                          className={`flex min-h-[44px] items-center justify-center gap-1 rounded-[var(--radius-control)] border font-ui text-xs font-semibold cursor-pointer disabled:cursor-not-allowed disabled:opacity-45 ${
                            chassisSpec.brakeType === br.id && unlocked
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                          }`}
                        >
                          {!unlocked && <Lock className="h-3 w-3 shrink-0" />}
                          <span>{br.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <SliderField
                  label="Robustheits-Fokus (Traglast)"
                  value={chassisSpec.ruggednessFocus}
                  min={0}
                  max={100}
                  onChange={(ruggednessFocus) =>
                    setChassisSpec((s) => ({ ...s, ruggednessFocus }))
                  }
                  leftLabel="Leichtbau"
                  rightLabel="Schwerlast (+Traglast & Gewicht)"
                />
              </div>
            );
          })()}
        </div>
      </BottomSheet>

      {/* ==================== BOTTOM SHEET 2: MODELL-, VARIANTEN- & FACELIFT-KONFIGURATOR ==================== */}
      <BottomSheet
        open={modelSheetOpen}
        onOpenChange={setModelSheetOpen}
        title={
          editingModel
            ? `Überarbeiten: ${editingModel.name}`
            : variantParentModel
              ? `Variante: ${variantParentModel.name}`
              : 'Neues Modell entwerfen'
        }
        subtitle={
          editingModel
            ? 'Neue Technik für ein bestehendes Modell. Währenddessen wird es nicht gebaut.'
            : variantParentModel
              ? 'Motorisierung, Abstimmung & Ausstattung auf bestehender Basis-Plattform'
              : 'Ihr Entwurf wird automatisch gemerkt'
        }
        footer={(() => {
          const fitBlocked = modelPreview?.engineeringReport?.engineFitment.fits === false;
          const nextStepLabels: Record<1 | 2 | 3, string> = {
            1: 'Weiter: Antrieb & Technik →',
            2: 'Weiter: Qualität & Extras →',
            3: 'Weiter: Preis & Märkte →',
          };
          return (
            <div className="flex items-center gap-2">
              {modelStep > 1 && (
                <button
                  type="button"
                  onClick={() => setModelStep((s) => Math.max(1, s - 1) as 1 | 2 | 3 | 4)}
                  className="era-btn era-btn-secondary min-h-[48px] px-4 text-xs"
                >
                  ← Zurück
                </button>
              )}
              {modelStep < 4 ? (
                <button
                  type="button"
                  onClick={() => setModelStep((s) => Math.min(4, s + 1) as 1 | 2 | 3 | 4)}
                  className="era-btn era-btn-primary min-h-[48px] flex-1 text-xs"
                >
                  {nextStepLabels[modelStep as 1 | 2 | 3]}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!selectedEngineId || !selectedTransId || !selectedChassisId || fitBlocked}
                  onClick={handleSubmitModelSheet}
                  className="era-btn era-btn-primary min-h-[48px] flex-1 text-xs"
                >
                  {fitBlocked ? (
                    <AlertTriangle className="h-4 w-4" />
                  ) : (
                    <Cog className="h-4 w-4" />
                  )}
                  <span>
                    {fitBlocked
                      ? 'Motorblock passt nicht (Schritt 2 prüfen)'
                      : editingModel
                        ? 'Überarbeitung starten'
                        : variantParentModel
                          ? 'Modellvariante entwickeln'
                          : 'Modell-Entwicklung starten'}
                  </span>
                </button>
              )}
            </div>
          );
        })()}
      >
        <div className="flex flex-col gap-3.5">
          {/* Fixierter Sticky-Header: Silhouette + RadarChart + Stückkosten/Marge + 4-Schritte-Leiste */}
          <div
            style={{
              backgroundColor: 'var(--bg-elevated)',
              borderColor: 'var(--border-primary)',
            }}
            className="sticky -top-3.5 z-20 -mx-4 border-b px-3 py-2 shadow-sm"
          >
            <div className="grid grid-cols-12 items-center gap-2">
              <div className="col-span-6 flex flex-col gap-1">
                <VehicleSilhouette
                  bodyStyleId={bodyStyleId}
                  wheelbaseMm={selectedChassisComp?.chassisSpec?.wheelbaseMm ?? 2550}
                  cylinders={selectedEngineComp?.engineSpec?.cylinders ?? 2}
                  eraThemeId={eraThemeId}
                  bodyMaterial={bodyMaterial}
                  visualVariantIndex={visualVariantIndex}
                  svgGeometry={
                    STATIC_DATASET.bodyStyles.find((b) => b.id === bodyStyleId)
                      ?.svgGeometry
                  }
                  compact
                />
                <div className="grid grid-cols-2 gap-1 text-[10px]">
                  <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-1">
                    <div className="font-ui text-[var(--text-muted)]">Stückkosten</div>
                    <div className="font-mono-num font-bold text-[var(--text-primary)]">
                      {formatCurrency(previewUnitCost)}
                    </div>
                  </div>
                  <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-1">
                    <div className="font-ui text-[var(--text-muted)]">Marge</div>
                    <div
                      className={`font-mono-num font-bold ${
                        unitMarginUsd >= 0
                          ? 'text-[var(--status-green-text)]'
                          : 'text-[var(--status-red-text)]'
                      }`}
                    >
                      {formatCurrency(unitMarginUsd, { signed: true })} ({marginPct}%)
                    </div>
                  </div>
                  <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-1">
                    <div className="font-ui text-[var(--text-muted)]">Sicherheit</div>
                    <div className="font-mono-num font-bold text-[var(--accent-text)]">
                      {(modelPreview?.safetyStars ?? 1.5).toFixed(1)} ★
                    </div>
                  </div>
                  <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-1.5 py-1">
                    <div className="font-ui text-[var(--text-muted)]">Plattform</div>
                    <div className="font-mono-num font-bold text-[var(--status-green-text)]">
                      {modelPreview?.platformSharingDiscountPct ?? 0} % gespart
                    </div>
                  </div>
                </div>
              </div>

              <div className="col-span-6 flex flex-col items-center gap-1">
                <RadarChart
                  attributes={modelPreview?.attributes ?? EMPTY_ATTRIBUTES}
                  referenceAttributes={(editingModel ?? variantParentModel)?.attributes}
                  size={144}
                  compact
                />
                <div className="font-mono-num text-[10px] font-semibold text-[var(--text-muted)]">
                  Entwicklung: {modelPreview?.rdRequiredPoints ?? 0} Pkt. ·{' '}
                  {(modelPreview?.racHorsepower ?? 0).toFixed(1)} Steuer-PS
                </div>
                {modelPreview?.estimatedMediaReviewRange && (
                  <MediaReviewRangeBadge
                    estimate={modelPreview.estimatedMediaReviewRange}
                  />
                )}
                {(modelPreview?.optionalExtraRevenuePerUnitUsd ?? 0) > 0 && (
                  <div className="font-mono-num text-[10px] font-semibold text-[var(--status-green-text)]">
                    Extras-Marge: +
                    {formatCurrency(
                      (modelPreview?.optionalExtraRevenuePerUnitUsd ?? 0) -
                        (modelPreview?.optionalExtraCostPerUnitUsd ?? 0)
                    )}
                    pro Auto
                  </div>
                )}
              </div>
            </div>

            {/* 4-Schritte-Navigation */}
            {(() => {
              const fitBlocked = modelPreview?.engineeringReport?.engineFitment.fits === false;
              const hasRegWarn = configuratorRegWarnings.length > 0;
              const steps: Array<{ id: 1 | 2 | 3 | 4; label: string; alert?: 'red' | 'yellow' }> = [
                { id: 1, label: '1. Basis' },
                { id: 2, label: '2. Technik', alert: fitBlocked ? 'red' : undefined },
                { id: 3, label: '3. Extras' },
                {
                  id: 4,
                  label: '4. Markt',
                  alert: hasRegWarn
                    ? configuratorRegWarnings.some((w) => w.isBan)
                      ? 'red'
                      : 'yellow'
                    : undefined,
                },
              ];
              return (
                <div className="mt-2 grid grid-cols-4 gap-1">
                  {steps.map((st) => {
                    const active = modelStep === st.id;
                    return (
                      <button
                        key={st.id}
                        type="button"
                        onClick={() => setModelStep(st.id)}
                        className={`relative flex min-h-[36px] items-center justify-center gap-1 rounded-[var(--radius-control)] border px-1.5 text-[11px] font-ui font-bold transition-colors cursor-pointer ${
                          active
                            ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                            : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                        }`}
                      >
                        <span className="truncate">{st.label}</span>
                        {st.alert && (
                          <span
                            className={`h-2 w-2 shrink-0 rounded-full ${
                              st.alert === 'red' ? 'bg-red-500' : 'bg-amber-400'
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          {/* Live-Compliance-Warnung */}
          {modelStep === 4 && configuratorRegWarnings.length > 0 && (
            <div
              style={{
                backgroundColor: configuratorRegWarnings.some((w) => w.isBan)
                  ? 'var(--status-red-bg)'
                  : 'var(--status-yellow-bg)',
                borderColor: configuratorRegWarnings.some((w) => w.isBan)
                  ? 'var(--status-red-border)'
                  : 'var(--status-yellow-border)',
                color: configuratorRegWarnings.some((w) => w.isBan)
                  ? 'var(--status-red-text)'
                  : 'var(--status-yellow-text)',
              }}
              className="rounded-[var(--radius-control)] border p-2.5 text-xs font-ui"
            >
              <div className="flex items-center gap-1.5 font-bold">
                <ShieldAlert className="h-4 w-4 shrink-0" />
                <span>Zulassungs-Hinweis für gewählte Märkte</span>
              </div>
              <ul className="mt-1 flex flex-col gap-0.5 text-[11px]">
                {configuratorRegWarnings.map((w, idx) => (
                  <li key={idx}>
                    • <strong>{w.region}:</strong> {w.text}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Auto-Foto Prognose-Spannen für jedes Kriterium */}
          {modelStep === 4 && modelPreview?.estimatedMediaReviewRange && (
            <MediaReviewEstimateCard
              estimate={modelPreview.estimatedMediaReviewRange}
              compact
            />
          )}

          {/* Personal- & Kompetenz-Einfluss */}
          {modelStep === 4 && modelPreview?.capabilitySummary && (
            <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-ui text-xs font-bold text-[var(--text-primary)]">
                  Was Ihre Kompetenzen bewirken
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setModelSheetOpen(false);
                    setRdSubTab('skills');
                  }}
                  className="font-ui inline-flex min-h-[32px] items-center gap-1 rounded-[var(--radius-control)] border border-[var(--accent-primary)] bg-[var(--accent-soft)] px-2 text-[11px] font-semibold text-[var(--accent-text)] cursor-pointer"
                >
                  <GitBranch className="h-3 w-3 shrink-0" />
                  <span>Kompetenzen & Fachkräfte</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4 text-[10px]">
                {(
                  [
                    ['powertrain_eng', 'Antrieb'],
                    ['body_design', 'Design'],
                    ['production_craft', 'Fertigung'],
                    ['testing_qa', 'Prüfung'],
                  ] as const
                ).map(([deptId, label]) => {
                  const pct = Math.round(
                    (modelPreview.capabilitySummary?.deptExecution[deptId] ?? 1) * 100
                  );
                  const tone =
                    pct >= 100
                      ? 'text-[var(--status-green-text)]'
                      : pct >= 82
                        ? 'text-[var(--text-primary)]'
                        : 'text-[var(--status-red-text)]';
                  return (
                    <div
                      key={deptId}
                      className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2 py-1"
                    >
                      <div className="font-ui text-[var(--text-muted)]">{label}</div>
                      <div className={`font-mono-num font-bold ${tone}`}>{pct} %</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Karosserie-Designvariante (1–10) */}
          {modelStep === 1 && (
          <>
          <div className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-ui text-xs font-semibold text-[var(--text-primary)]">
                Karosserie-Designvariante (1–10)
              </span>
              <span className="font-mono-num text-[10px] font-semibold text-[var(--text-muted)]">
                Variante #{visualVariantIndex} ·{' '}
                {VEHICLE_VISUAL_VARIANTS.find((v) => v.index === visualVariantIndex)
                  ?.label ?? 'Klassik'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
              {VEHICLE_VISUAL_VARIANTS.map((variant) => {
                const active = visualVariantIndex === variant.index;
                return (
                  <button
                    key={variant.index}
                    type="button"
                    onClick={() => setVisualVariantIndex(variant.index)}
                    title={variant.shortDesc}
                    className={`flex min-h-[44px] flex-col items-start justify-center rounded-[var(--radius-control)] border px-2 py-1 text-left cursor-pointer ${
                      active
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-bold'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="font-mono-num text-[10px] opacity-85">
                      #{variant.index}
                    </span>
                    <span className="font-ui w-full truncate text-[10px] leading-tight">
                      {variant.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Modellname & Karosserieform */}
          {!editingModel && (
            <>
              {variantParentModel && (
                <div className="space-y-2 rounded-[var(--radius-control)] border border-[var(--accent-primary)] bg-[var(--accent-soft)] p-2.5">
                  <div className="font-ui text-xs font-bold text-[var(--text-primary)]">
                    Baukasten-Variante auf Basis „{variantParentModel.name}“
                  </div>
                  <div className="font-ui text-[11px] text-[var(--text-secondary)]">
                    Karosserieform und Fahrgestell bleiben identisch — geringere Entwicklungskosten und gemeinsamer Produktionsmix im Werk ohne Umrüst-Stillstand.
                  </div>
                  <div>
                    <label
                      htmlFor="variant-label-input"
                      className="font-ui block text-xs font-semibold text-[var(--text-primary)]"
                    >
                      Varianten-Kürzel
                    </label>
                    <input
                      id="variant-label-input"
                      type="text"
                      maxLength={20}
                      value={variantLabel}
                      onChange={(e) => {
                        const val = e.target.value;
                        setVariantLabel(val);
                        setModelName(`${variantParentModel.name} ${val}`);
                      }}
                      className="font-ui mt-1 min-h-[42px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-sm text-[var(--text-primary)]"
                    />
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {['Sport', 'Luxus', 'Touring', 'Spezial', 'Spar'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setVariantLabel(preset);
                            setModelName(`${variantParentModel.name} ${preset}`);
                          }}
                          className={`min-h-[34px] rounded-[var(--radius-control)] border px-2.5 text-xs font-ui font-semibold ${
                            variantLabel === preset
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              <div>
                <label
                  htmlFor="model-name-input"
                  className="font-ui block text-xs font-semibold text-[var(--text-primary)]"
                >
                  Modellbezeichnung
                </label>
                <input
                  id="model-name-input"
                  type="text"
                  maxLength={40}
                  value={modelName}
                  onChange={(e) => setModelName(e.target.value)}
                  className="font-ui mt-1 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)]"
                />
              </div>

              {!variantParentModel && (
                <div>
                  <div className="font-ui mb-1 text-xs font-semibold text-[var(--text-primary)]">
                    Karosserieform
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {STATIC_DATASET.bodyStyles
                      .filter((b) => b.availableFromYear <= currentYear)
                      .map((bs) => {
                        const active = bodyStyleId === bs.id;
                        const isObsolete =
                          bs.obsoleteAfterYear !== undefined &&
                          bs.obsoleteAfterYear < currentYear;
                        return (
                          <button
                            key={bs.id}
                            type="button"
                            onClick={() => setBodyStyleId(bs.id)}
                            className={`flex min-h-[44px] items-center justify-between gap-2 rounded-[var(--radius-control)] border px-2.5 py-2 text-left text-xs cursor-pointer ${
                              active
                                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] font-bold text-[var(--text-primary)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                            }`}
                          >
                            <span className="truncate">{bs.name}</span>
                            <span className="font-mono-num shrink-0 text-[10px]">
                              {isObsolete ? 'Veraltet' : `${bs.weightKgBase}kg`}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}
            </>
          )}

          </>
          )}

          {/* Plattform-Komponenten: Motor, Getriebe, Chassis */}
          {modelStep === 2 && (
          <>
          <div className="grid grid-cols-1 gap-2.5">
            <div>
              <label
                htmlFor="model-engine-select"
                className="font-ui block text-xs font-semibold text-[var(--text-primary)]"
              >
                Motor
              </label>
              <select
                id="model-engine-select"
                value={selectedEngineId}
                onChange={(e) => setSelectedEngineId(e.target.value)}
                className="font-ui mt-1 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)]"
              >
                {engines.map((e) => {
                  const em = e.engineSpec
                    ? computeEngineEngineering(e.engineSpec, currentEra, playerCompany.unlockedTechIds)
                    : null;
                  return (
                    <option key={e.id} value={e.id}>
                      {e.name} · {formatCurrency(e.unitCostUsd)}
                      {em
                        ? ` · ${em.horsepowerPs} PS / ${em.torqueNm} Nm · ${e.weightKg}kg · Größe ${em.blockSizeClass}`
                        : ` · ${e.racHorsepower.toFixed(1)} Steuer-PS`}
                      {e.status === 'in_rd' ? ' (in Entwicklung)' : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label
                htmlFor="model-trans-select"
                className="font-ui block text-xs font-semibold text-[var(--text-primary)]"
              >
                Getriebe
              </label>
              <select
                id="model-trans-select"
                value={selectedTransId}
                onChange={(e) => setSelectedTransId(e.target.value)}
                className="font-ui mt-1 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)]"
              >
                {transmissions.map((t) => {
                  const tm = t.transmissionSpec
                    ? computeTransmissionEngineering(t.transmissionSpec)
                    : null;
                  return (
                    <option key={t.id} value={t.id}>
                      {t.name} · {formatCurrency(t.unitCostUsd)}
                      {tm ? ` · max. ${tm.effectiveMaxTorqueNm} Nm · ${tm.driveTypeLabel}` : ''}
                      {t.status === 'in_rd' ? ' (in Entwicklung)' : ''}
                    </option>
                  );
                })}
              </select>
            </div>

            <div>
              <label
                htmlFor="model-chassis-select"
                className="font-ui block text-xs font-semibold text-[var(--text-primary)]"
              >
                Fahrgestell{variantParentModel ? ' (vom Basismodell)' : ''}
              </label>
              <select
                id="model-chassis-select"
                disabled={Boolean(variantParentModel)}
                value={selectedChassisId}
                onChange={(e) => setSelectedChassisId(e.target.value)}
                className="font-ui mt-1 min-h-[44px] w-full rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-xs text-[var(--text-primary)] disabled:opacity-65"
              >
                {chassises.map((c) => {
                  const cm = c.chassisSpec ? computeChassisEngineering(c.chassisSpec) : null;
                  return (
                    <option key={c.id} value={c.id}>
                      {c.name} · {formatCurrency(c.unitCostUsd)}
                      {cm
                        ? ` · Motorraum ${cm.baySizeClass} (${cm.maxEngineLengthCm}×${cm.maxEngineWidthCm}cm, max. ${cm.maxEngineWeightKg}kg)`
                        : ''}
                      {c.status === 'in_rd' ? ' (in Entwicklung)' : ''}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* Live Technik-Check, Leistungsgewicht & Bewertungs-Zusammensetzung */}
          {modelPreview?.engineeringReport && (() => {
            const rep = modelPreview.engineeringReport;
            const fitTone = rep.engineFitment.fits ? 'good' : 'bad';
            const transTone =
              rep.transmissionMatch.status === 'optimal'
                ? 'good'
                : rep.transmissionMatch.status === 'critical'
                  ? 'bad'
                  : 'warn';
            const brakeTone =
              rep.brakeMatch.status === 'optimal'
                ? 'good'
                : rep.brakeMatch.status === 'underbraked'
                  ? 'bad'
                  : 'warn';
            const attrKeys: Array<keyof VehicleAttributes> = [
              'performance',
              'efficiency',
              'reliability',
              'comfort',
              'safety',
              'style',
            ];
            return (
              <div className="rounded-[var(--radius-control)] border border-[var(--border-primary)] bg-[var(--bg-surface)] p-2.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-1">
                  <div className="font-ui text-xs font-bold text-[var(--text-primary)]">
                    Passt die Technik zusammen?
                  </div>
                  <span className="font-mono-num text-[10px] font-semibold text-[var(--text-muted)]">
                    {rep.horsepowerPs} PS · {rep.torqueNm} Nm · {modelPreview.weightKg} kg
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  <StatPill
                    label="kg pro PS"
                    value={`${rep.powerToWeightKgPerPs.toFixed(1)} kg/PS`}
                    tone={rep.powerToWeightTone}
                  />
                  <StatPill
                    label="Motorraum"
                    value={rep.engineFitment.fits ? 'Passt' : 'Zu groß!'}
                    tone={fitTone}
                  />
                  <StatPill
                    label="Getriebe-Last"
                    value={`${rep.transmissionMatch.loadPct} %`}
                    tone={transTone}
                  />
                  <StatPill
                    label="Brems-Last"
                    value={`${Math.max(rep.brakeMatch.weightLoadPct, rep.brakeMatch.powerLoadPct)} %`}
                    tone={brakeTone}
                  />
                </div>

                <div className="flex flex-col gap-1">
                  {rep.diagnostics.map((d, idx) => (
                    <div
                      key={`${d.area}-${idx}`}
                      style={{
                        backgroundColor:
                          d.severity === 'error'
                            ? 'var(--status-red-bg)'
                            : d.severity === 'warn'
                              ? 'var(--status-yellow-bg)'
                              : 'var(--status-green-bg)',
                        borderColor:
                          d.severity === 'error'
                            ? 'var(--status-red-border)'
                            : d.severity === 'warn'
                              ? 'var(--status-yellow-border)'
                              : 'var(--status-green-border)',
                        color:
                          d.severity === 'error'
                            ? 'var(--status-red-text)'
                            : d.severity === 'warn'
                              ? 'var(--status-yellow-text)'
                              : 'var(--status-green-text)',
                      }}
                      className="rounded border px-2 py-1.5 text-[11px] font-ui"
                    >
                      <div className="font-bold">{d.title}</div>
                      <div className="opacity-90 leading-snug">{d.detail}</div>
                    </div>
                  ))}
                </div>

                {/* Transparenz: Beitrag jedes Bauteils zur Gesamtbewertung */}
                <div className="rounded border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-2">
                  <div className="font-ui mb-1.5 text-[11px] font-bold text-[var(--text-primary)]">
                    Anteil der Bauteile an der Gesamtbewertung (Rohpunkte → Endwert / 100)
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full text-[10px] font-mono-num">
                      <thead>
                        <tr className="border-b border-[var(--border-subtle)] text-[var(--text-muted)]">
                          <th className="py-1 text-left font-ui font-semibold">Wert</th>
                          <th className="py-1 text-right">Motor</th>
                          <th className="py-1 text-right">Getr.</th>
                          <th className="py-1 text-right">Chas.</th>
                          <th className="py-1 text-right">Aufb.</th>
                          <th className="py-1 text-right">Physik</th>
                          <th className="py-1 text-right font-bold text-[var(--text-primary)]">Ges.</th>
                        </tr>
                      </thead>
                      <tbody>
                        {attrKeys.map((k) => {
                          const syn = rep.componentBreakdown.synergyAndWeight[k] ?? 0;
                          return (
                            <tr key={k} className="border-b border-[var(--border-subtle)]/50 last:border-0">
                              <td className="py-0.5 font-ui font-semibold text-[var(--text-secondary)]">
                                {formatStatLabel(k)}
                              </td>
                              <td className="py-0.5 text-right text-[var(--text-primary)]">
                                {(rep.componentBreakdown.engine[k] ?? 0).toFixed(0)}
                              </td>
                              <td className="py-0.5 text-right text-[var(--text-primary)]">
                                {(rep.componentBreakdown.transmission[k] ?? 0).toFixed(0)}
                              </td>
                              <td className="py-0.5 text-right text-[var(--text-primary)]">
                                {(rep.componentBreakdown.chassis[k] ?? 0).toFixed(0)}
                              </td>
                              <td className="py-0.5 text-right text-[var(--text-primary)]">
                                {(rep.componentBreakdown.bodyAndTrim[k] ?? 0).toFixed(0)}
                              </td>
                              <td
                                className={`py-0.5 text-right font-semibold ${
                                  syn > 0.2
                                    ? 'text-[var(--status-green-text)]'
                                    : syn < -0.2
                                      ? 'text-[var(--status-red-text)]'
                                      : 'text-[var(--text-muted)]'
                                }`}
                              >
                                {syn >= 0 ? `+${syn.toFixed(1)}` : syn.toFixed(1)}
                              </td>
                              <td className="py-0.5 text-right font-bold text-[var(--accent-text)]">
                                {modelPreview.attributes[k]}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            );
          })()}
          </>
          )}

          {/* Preis-Slider */}
          {modelStep === 4 && (
          <SliderField
            label={editingModel ? 'Preis im Heimatmarkt' : 'Verkaufspreis'}
            value={initialPriceUsd}
            min={Math.max(150, Math.round(previewUnitCost * 0.75))}
            max={Math.max(3500, Math.round(previewUnitCost * 3.5))}
            step={10}
            onChange={(price) => {
              setPriceTouched(true);
              setInitialPriceUsd(price);
            }}
            formatValue={(v) => formatCurrency(v)}
            leftLabel="Kampfpreis"
            rightLabel="Luxuspreis"
            hint={
              modelPreview?.fairPriceUsd
                ? `Käufer finden bis etwa ${formatCurrency(Math.round(modelPreview.fairPriceUsd / 10) * 10)} angemessen. Darüber sinkt das Interesse schnell.`
                : undefined
            }
          />
          )}

          {/* Innenraum */}
          {modelStep === 3 && (
          <div>
            <div className="font-ui mb-1 flex items-center justify-between text-xs font-semibold text-[var(--text-primary)]">
              <span>Innenausstattung</span>
              {companyCaps && companyCaps.unlockedInteriors.length < INTERIOR_OPTIONS.length && (
                <button
                  type="button"
                  onClick={() => {
                    setModelSheetOpen(false);
                    setRdSubTab('skills');
                  }}
                  className="font-ui text-[10px] font-semibold text-[var(--accent-text)] underline cursor-pointer"
                >
                  Mehr freischalten
                </button>
              )}
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
              {INTERIOR_OPTIONS.map((opt) => {
                const unlocked = companyCaps
                  ? companyCaps.unlockedInteriors.includes(opt.id)
                  : true;
                const reqLabel =
                  opt.id === 'comfort'
                    ? 'Benötigt: Stellmacher- & Sattlerkunst'
                    : opt.id === 'luxury'
                      ? 'Benötigt: Edelkarosserie & Maßausstattung'
                      : undefined;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={!unlocked}
                    title={unlocked ? undefined : reqLabel}
                    onClick={() => unlocked && setInteriorLevel(opt.id)}
                    className={`flex min-h-[44px] flex-col items-center justify-center rounded-[var(--radius-control)] border px-2 py-1 text-xs ${
                      !unlocked
                        ? 'cursor-not-allowed border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)] opacity-60'
                        : interiorLevel === opt.id
                          ? 'cursor-pointer border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)] font-bold'
                          : 'cursor-pointer border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="inline-flex items-center gap-1">
                      {!unlocked && <Lock className="h-3 w-3 shrink-0" />}
                      <span>{opt.label}</span>
                    </span>
                    <span className="font-mono-num text-[10px] opacity-80">
                      {unlocked ? opt.costHint : opt.id === 'comfort' ? 'Kompetenz: Sattlerei' : 'Kompetenz: Edelkarosserie'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          )}

          {/* Karosseriematerial */}
          {modelStep === 1 && (
          <div>
            <div className="font-ui mb-1 text-xs font-semibold text-[var(--text-primary)]">
              Karosserie-Bauweise
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setBodyMaterial('wood_steel')}
                className={`min-h-[44px] rounded-[var(--radius-control)] border px-2 text-xs font-ui font-semibold cursor-pointer ${
                  bodyMaterial === 'wood_steel'
                    ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                    : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                }`}
              >
                Holz-Stahl-Mischbau
              </button>
              {(() => {
                const steelUnlocked = companyCaps
                  ? companyCaps.unlockedBodyMaterials.includes('all_steel')
                  : true;
                return (
                  <button
                    type="button"
                    disabled={!steelUnlocked}
                    title={
                      steelUnlocked
                        ? undefined
                        : 'Benötigt: Blechpresswerk & Umformtechnik (oder Ganzstahl-Tech)'
                    }
                    onClick={() => steelUnlocked && setBodyMaterial('all_steel')}
                    className={`flex min-h-[44px] items-center justify-center gap-1 rounded-[var(--radius-control)] border px-2 text-xs font-ui font-semibold ${
                      !steelUnlocked
                        ? 'cursor-not-allowed border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-muted)] opacity-60'
                        : bodyMaterial === 'all_steel'
                          ? 'cursor-pointer border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                          : 'cursor-pointer border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)]'
                    }`}
                  >
                    {!steelUnlocked && <Lock className="h-3.5 w-3.5 shrink-0" />}
                    <span>
                      {steelUnlocked
                        ? 'Ganzstahl-Karosserie (+$45)'
                        : 'Ganzstahl (Kompetenz: Blechpresswerk)'}
                    </span>
                  </button>
                );
              })()}
            </div>
          </div>
          )}

          {/* Material- & Verarbeitungsqualität */}
          {modelStep === 3 && (() => {
            const maxMat = companyCaps?.maxMaterialQuality ?? 100;
            const maxWork = companyCaps?.maxWorkmanshipQuality ?? 100;
            return (
              <div className="grid grid-cols-1 gap-3 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-ui text-xs font-bold text-[var(--text-primary)]">
                    Materialgüte & Verarbeitungsqualität
                  </span>
                  {(maxMat < 100 || maxWork < 100) && (
                    <button
                      type="button"
                      onClick={() => {
                        setModelSheetOpen(false);
                        setRdSubTab('skills');
                      }}
                      className="font-ui text-[10px] font-semibold text-[var(--accent-text)] underline cursor-pointer"
                    >
                      Mehr freischalten
                    </button>
                  )}
                </div>
                <SliderField
                  label="Materialqualität (Rahmen, Bleche, Interieur)"
                  value={Math.min(materialQuality, maxMat)}
                  min={0}
                  max={maxMat}
                  step={1}
                  unit="/100"
                  onChange={(v) => setMaterialQuality(Math.min(v, maxMat))}
                  leftLabel="Einfach (−Kosten)"
                  rightLabel={`Höchstens ${maxMat}/100`}
                  hint={
                    maxMat < 100
                      ? `Mehr geht erst mit weiteren Kompetenzen. Derzeit höchstens ${maxMat}/100`
                      : undefined
                  }
                />
                <SliderField
                  label="Verarbeitung"
                  value={Math.min(workmanshipQuality, maxWork)}
                  min={0}
                  max={maxWork}
                  step={1}
                  unit="/100"
                  onChange={(v) => setWorkmanshipQuality(Math.min(v, maxWork))}
                  leftLabel="Schnellmontage"
                  rightLabel={`Höchstens ${maxWork}/100`}
                  hint={
                    maxWork < 100
                      ? `Mehr geht erst mit weiteren Kompetenzen. Derzeit höchstens ${maxWork}/100`
                      : undefined
                  }
                />
              </div>
            );
          })()}

          {/* Abstimmung / Tuning-Fokus */}
          {modelStep === 2 && (
          <div>
            <div className="font-ui mb-1 text-xs font-semibold text-[var(--text-primary)]">
              Fahrwerks- & Motorabstimmung
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(TUNING_FOCUS_META) as TuningFocus[]).map((key) => {
                const meta = TUNING_FOCUS_META[key];
                const active = tuningFocus === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setTuningFocus(key)}
                    className={`flex min-h-[48px] flex-col items-start justify-center rounded-[var(--radius-control)] border px-2.5 py-1.5 text-left cursor-pointer ${
                      active
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                    }`}
                  >
                    <span className="font-ui text-xs font-bold text-[var(--text-primary)]">
                      {meta.label}
                    </span>
                    <span className="font-ui text-[10px] leading-snug text-[var(--text-muted)]">
                      {meta.shortDesc}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          )}

          {/* Lackierung & Finish */}
          {modelStep === 1 && (
          <div>
            <div className="font-ui mb-1 text-xs font-semibold text-[var(--text-primary)]">
              Lackierung & Oberflächenfinish
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(PAINT_FINISH_META) as PaintFinish[]).map((key) => {
                const meta = PAINT_FINISH_META[key];
                const unlocked = companyCaps
                  ? companyCaps.unlockedPaintFinishes.includes(key)
                  : true;
                const active = paintFinish === key;
                const reqLabel =
                  key === 'two_tone_lacquer'
                    ? 'Benötigt: Rahmen- & Federungsbau oder Spritzlackierung'
                    : key === 'coachbuilt_gloss'
                      ? 'Benötigt: Edelkarosserie oder Spritzlackierung'
                      : undefined;
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={!unlocked}
                    title={unlocked ? undefined : reqLabel}
                    onClick={() => unlocked && setPaintFinish(key)}
                    className={`flex min-h-[48px] flex-col items-start justify-center rounded-[var(--radius-control)] border px-2.5 py-1.5 text-left ${
                      !unlocked
                        ? 'cursor-not-allowed border-[var(--border-subtle)] bg-[var(--bg-elevated)] opacity-60'
                        : active
                          ? 'cursor-pointer border-[var(--accent-primary)] bg-[var(--accent-soft)]'
                          : 'cursor-pointer border-[var(--border-subtle)] bg-[var(--bg-surface)]'
                    }`}
                  >
                    <span className="font-ui inline-flex items-center gap-1 text-xs font-bold text-[var(--text-primary)]">
                      {!unlocked && <Lock className="h-3 w-3 shrink-0" />}
                      <span>{meta.label}</span>
                    </span>
                    <span className="font-ui text-[10px] leading-snug text-[var(--text-muted)]">
                      {unlocked
                        ? meta.hint
                        : key === 'two_tone_lacquer'
                          ? 'Kompetenz: Spritzlack / Rahmenbau'
                          : 'Kompetenz: Edelkarosserie / Lack'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
          )}

          {/* Zusatzfunktionen (Serie kostenlos oder gegen Aufpreis) */}
          {modelStep === 3 && (
          <>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="font-ui text-xs font-semibold text-[var(--text-primary)]">
                Zusatzfunktionen & Sonderausstattung
              </span>
              <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                {extraFeatures.length} aktiv
              </span>
            </div>
            <div className="space-y-2">
              {EXTRA_FEATURES.filter((f) => f.availableFromYear <= currentYear).map((feat) => {
                const currentCfg = extraFeatures.find((e) => e.featureId === feat.id);
                const mode = currentCfg?.mode ?? 'off';
                const setFeatureMode = (nextMode: 'off' | 'standard' | 'optional') => {
                  setExtraFeatures((prev) => {
                    const filtered = prev.filter((e) => e.featureId !== feat.id);
                    if (nextMode === 'off') return filtered;
                    return [...filtered, { featureId: feat.id, mode: nextMode }];
                  });
                };

                return (
                  <div
                    key={feat.id}
                    className="rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="font-ui text-xs font-bold text-[var(--text-primary)]">
                          {feat.name}
                        </div>
                        <div className="font-ui text-[11px] leading-snug text-[var(--text-muted)]">
                          {feat.description}
                        </div>
                      </div>
                      <span className="font-mono-num shrink-0 text-[10px] font-semibold text-[var(--text-secondary)]">
                        Kosten +${feat.unitCostUsd} · Aufpr. +${feat.optionPriceUsd}
                      </span>
                    </div>

                    <div className="grid grid-cols-3 gap-1.5">
                      {(
                        [
                          { id: 'off', label: 'Aus' },
                          { id: 'standard', label: 'Serie (kostenlos)' },
                          { id: 'optional', label: `Aufpreis (+$${feat.optionPriceUsd})` },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setFeatureMode(opt.id)}
                          className={`min-h-[38px] rounded-[var(--radius-control)] border px-2 py-1 font-ui text-[11px] font-semibold cursor-pointer ${
                            mode === opt.id
                              ? 'border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--text-on-accent)]'
                              : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--text-secondary)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* QS-Level Slider */}
          {(() => {
            const maxQaPct = Math.round((companyCaps?.maxQaLevel ?? 1.5) * 100);
            return (
              <SliderField
                label="Qualitätssicherung (Prüfaufwand)"
                value={Math.min(Math.round(qaLevel * 100), maxQaPct)}
                min={50}
                max={maxQaPct}
                step={5}
                unit=" %"
                onChange={(pct) => setQaLevel(Math.min(pct, maxQaPct) / 100)}
                leftLabel="50 % (Billig, Rückrufe!)"
                rightLabel={`Höchstens ${maxQaPct} %`}
                hint={
                  maxQaPct < 150
                    ? `Aktuelles Obergrenze der Prüfung durch Fähigkeiten & Prüfingenieure: ${maxQaPct} %`
                    : undefined
                }
              />
            );
          })()}

          {/* Riskante Spar-Option */}
          <button
            type="button"
            onClick={() => setCutCornersActive((v) => !v)}
            aria-pressed={cutCornersActive}
            style={{
              backgroundColor: cutCornersActive
                ? 'var(--status-red-bg)'
                : 'var(--bg-surface)',
              borderColor: cutCornersActive
                ? 'var(--status-red-border)'
                : 'var(--border-subtle)',
              color: cutCornersActive
                ? 'var(--status-red-text)'
                : 'var(--text-primary)',
            }}
            className="flex min-h-[48px] items-start justify-between gap-3 rounded-[var(--radius-control)] border p-2.5 text-left cursor-pointer"
          >
            <div className="min-w-0 flex-1">
              <div className="font-ui flex items-center gap-1.5 text-xs font-bold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>Riskante Einsparung bei Material und Prüfung (-14 % Kosten)</span>
              </div>
              <p className="font-ui mt-0.5 text-[11px] opacity-85">
                Senkt Stückkosten drastisch, aber reduziert Zuverlässigkeit/Sicherheit und löst häufig teure Rückrufaktionen & Image-Schäden aus.
              </p>
            </div>
            <span className="font-mono-num shrink-0 rounded border border-current px-2 py-0.5 text-[11px] font-bold">
              {cutCornersActive ? 'AKTIV' : 'AUS'}
            </span>
          </button>

          {/* Fahrzeug-Ausstattung aus Forschung */}
          <div>
            {(() => {
              const equipmentTechIds = playerCompany.unlockedTechIds.filter(isVehicleEquipmentTech);
              return (
                <>
                  <div className="font-ui mb-1 flex items-center justify-between text-xs font-semibold text-[var(--text-primary)]">
                    <span>Fahrzeug-Ausstattung aus Forschung</span>
                    <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                      {subsystemTechIds.filter(isVehicleEquipmentTech).length} gewählt
                    </span>
                  </div>
                  {equipmentTechIds.length === 0 ? (
                    <p className="font-ui rounded border border-dashed border-[var(--border-subtle)] p-2 text-[11px] text-[var(--text-muted)]">
                      Noch keine Fahrzeug-Ausstattungs-Technologien erforscht (z. B. Elektr. Scheinwerfer, Cord-Reifen, Sicherheitsglas). Alternativ können Sie unten Zulieferer-Kits einbauen.
                    </p>
                  ) : (
                    <div className="flex flex-col gap-1.5">
                      {equipmentTechIds.map((techId) => {
                        const tech = TECH_MAP.get(techId);
                        if (!tech) return null;
                        const checked = subsystemTechIds.includes(techId);
                        return (
                          <button
                            key={techId}
                            type="button"
                            onClick={() =>
                              setSubsystemTechIds((prev) =>
                                checked
                                  ? prev.filter((id) => id !== techId)
                                  : [...prev, techId]
                              )
                            }
                            className={`flex min-h-[44px] items-center justify-between gap-2 rounded-[var(--radius-control)] border px-2.5 py-1.5 text-left text-xs cursor-pointer ${
                              checked
                                ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] font-semibold text-[var(--text-primary)]'
                                : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="truncate">{tech.name}</div>
                              <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
                                {formatCurrency(tech.unitCostDeltaUsd, { signed: true })} ·{' '}
                                {tech.complianceTags.map(formatComplianceTag).join(', ')}
                              </div>
                            </div>
                            {checked && (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  <p className="mt-1.5 font-ui text-[10px] leading-snug text-[var(--text-muted)]">
                    Motor-, Getriebe-, Fahrgestell-, Karosserie- und Werks-Technologien wirken direkt in den jeweiligen Baukästen bzw. automatisch in der Fertigung.
                  </p>
                </>
              );
            })()}
          </div>

          {/* Zulieferer-Einbau-Kits */}
          <div>
            <div className="font-ui mb-1 flex items-center justify-between text-xs font-semibold text-[var(--text-primary)]">
              <span>Ausstattungspakete von Zulieferern</span>
              <span className="font-mono-num text-[11px] text-[var(--text-muted)]">
                {supplierKitIds.length} gewählt
              </span>
            </div>
            <div className="flex flex-col gap-1.5">
              {availableSupplierKits.map(({ supplierName, offering }) => {
                const checked = supplierKitIds.includes(offering.offeringId);
                return (
                  <button
                    key={offering.offeringId}
                    type="button"
                    onClick={() =>
                      setSupplierKitIds((prev) =>
                        checked
                          ? prev.filter((id) => id !== offering.offeringId)
                          : [...prev, offering.offeringId]
                      )
                    }
                    className={`flex min-h-[44px] items-center justify-between gap-2 rounded-[var(--radius-control)] border px-2.5 py-1.5 text-left text-xs cursor-pointer ${
                      checked
                        ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] font-semibold text-[var(--text-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate">
                        {offering.name}{' '}
                        <span className="text-[10px] opacity-75">({supplierName})</span>
                      </div>
                      <div className="font-mono-num text-[10px] text-[var(--text-muted)]">
                        +{formatCurrency(offering.unitPriceUsd)} pro Auto
                        {offering.grantedComplianceTags.length > 0
                          ? ` · ${offering.grantedComplianceTags.map(formatComplianceTag).join(', ')}`
                          : ''}
                      </div>
                    </div>
                    {checked && (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent-primary)]" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
          </>
          )}

          {/* Zielregionen (bei Neuentwurf) */}
          {modelStep === 4 && !editingModel && (
            <div>
              <div className="mb-1 flex flex-wrap items-center justify-between gap-1">
                <span className="font-ui text-xs font-semibold text-[var(--text-primary)]">
                  Zielregionen ({enabledRegionIds.length}/14)
                </span>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEnabledRegionIds([playerCompany.homeRegionId])}
                    className="min-h-[44px] rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-ui font-semibold cursor-pointer"
                  >
                    Nur Heimat
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setEnabledRegionIds(STATIC_DATASET.regions.map((r) => r.id))
                    }
                    className="min-h-[44px] rounded border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 text-xs font-ui font-semibold cursor-pointer"
                  >
                    Alle 14
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                {STATIC_DATASET.regions.map((reg) => {
                  const active = enabledRegionIds.includes(reg.id);
                  const regName = resolveReg(reg.id);
                  return (
                    <button
                      key={reg.id}
                      type="button"
                      onClick={() =>
                        setEnabledRegionIds((prev) =>
                          active
                            ? prev.length > 1
                              ? prev.filter((id) => id !== reg.id)
                              : prev
                            : [...prev, reg.id]
                        )
                      }
                      className={`flex min-h-[44px] items-center justify-between gap-1 rounded-[var(--radius-control)] border px-2 py-1 text-left text-[11px] font-ui cursor-pointer ${
                        active
                          ? 'border-[var(--accent-primary)] bg-[var(--accent-soft)] font-bold text-[var(--text-primary)]'
                          : 'border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)]'
                      }`}
                    >
                      <span className="truncate">{regName}</span>
                      {active && <Sparkles className="h-3 w-3 shrink-0 text-[var(--accent-primary)]" />}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </BottomSheet>
    </div>
  );
};
