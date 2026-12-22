import type { StartModelDesignPayload } from '../engine/types/commands';

const MODEL_DRAFT_KEY = 'automagnat.modelDraft';

/** An unfinished car design. It survives leaving the assistant, switching tabs and reloading. */
export interface ModelDraft {
  saveId: string | null;
  /** Set when an existing model is being reworked */
  editingModelId: string | null;
  /** Set when a variant of an existing model is being designed */
  variantParentId: string | null;
  variantLabel: string;
  step: 1 | 2 | 3 | 4;
  priceTouched: boolean;
  design: Required<Omit<StartModelDesignPayload, 'subsystemTechIds' | 'supplierKitIds'>> &
    Pick<StartModelDesignPayload, 'subsystemTechIds' | 'supplierKitIds'>;
}

export function loadModelDraft(saveId: string | null): ModelDraft | null {
  try {
    const raw = localStorage.getItem(MODEL_DRAFT_KEY);
    const draft = raw ? (JSON.parse(raw) as ModelDraft) : null;
    return draft?.design && draft.saveId === saveId ? draft : null;
  } catch {
    return null;
  }
}

export function storeModelDraft(draft: ModelDraft | null): void {
  try {
    if (draft) localStorage.setItem(MODEL_DRAFT_KEY, JSON.stringify(draft));
    else localStorage.removeItem(MODEL_DRAFT_KEY);
  } catch {
    // Without storage the draft is only lost when leaving the page
  }
}
