
import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { supabase } from "./lib/supabase";
import "./BusinessDataPlans.css";

type NetworkCode = "mtn" | "airtel" | "glo" | "9mobile";
type NetworkFilter = "all" | NetworkCode;
type ProviderCode = "mkkdata" | "smeplug";

type DataPlan = {
  id: string;
  provider_code: ProviderCode;
  provider_plan_id: string;
  network_code: NetworkCode;
  plan_name: string;
  plan_type: string;
  validity: string | null;
  provider_price: number | string | null;
  selling_price: number | string | null;
  is_enabled: boolean;
  provider_verified_at: string | null;
  manual_confirmed_at: string | null;
  catalog_source: "reference" | "manual" | "provider_sync";
};

type PlanForm = {
  provider_code: ProviderCode;
  network_code: NetworkCode;
  provider_plan_id: string;
  plan_name: string;
  plan_type: string;
  validity: string;
  provider_price: string;
  selling_price: string;
};

type Draft = {
  selling_price: string;
  is_enabled: boolean;
};

type Props = {
  businessId: string;
};

const NETWORKS: {
  code: NetworkFilter;
  label: string;
}[] = [
  { code: "all", label: "All Networks" },
  { code: "mtn", label: "MTN" },
  { code: "airtel", label: "Airtel" },
  { code: "glo", label: "Glo" },
  { code: "9mobile", label: "9mobile" },
];

const NETWORK_LABELS: Record<NetworkCode, string> = {
  mtn: "MTN",
  airtel: "Airtel",
  glo: "Glo",
  "9mobile": "9mobile",
};

function blankForm(): PlanForm {
  return {
    provider_code: "mkkdata",
    network_code: "mtn",
    provider_plan_id: "",
    plan_name: "",
    plan_type: "SME",
    validity: "1-month",
    provider_price: "",
    selling_price: "",
  };
}

function numberText(
  value: string | number | null
): string {
  return value === null ? "" : String(value);
}

function money(
  value: string | number | null
): string {
  if (value === null) {
    return "Not available";
  }

  const amount = Number(value);

  if (!Number.isFinite(amount)) {
    return "Not available";
  }

  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

function moneyInput(value: string): number | null {
  const cleaned = value.trim();

  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) {
    return null;
  }

  const amount = Number(cleaned);

  if (
    !Number.isFinite(amount) ||
    amount <= 0 ||
    amount > 9999999999.99
  ) {
    return null;
  }

  return amount;
}

function responseConfirmed(
  data: unknown,
  action: string,
  planId?: string
) {
  if (
    !data ||
    typeof data !== "object" ||
    Array.isArray(data)
  ) {
    throw new Error(
      "Invalid response from the server."
    );
  }

  const result = data as {
    success?: boolean;
    action?: string;
    plan_id?: string;
  };

  if (
    result.success !== true ||
    result.action !== action ||
    (
      planId !== undefined &&
      result.plan_id !== planId
    )
  ) {
    throw new Error(
      "The server did not confirm the request."
    );
  }
}

export default function BusinessDataPlans({
  businessId,
}: Props) {
  // =====================================
  // MAIN STATE
  // =====================================

  const [plans, setPlans] = useState<DataPlan[]>([]);

  const [drafts, setDrafts] = useState<
    Record<string, Draft>
  >({});

  const [network, setNetwork] =
    useState<NetworkFilter>("all");

  const [search, setSearch] = useState("");

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  // =====================================
  // ADD AND EDIT FORM
  // =====================================

  const [formOpen, setFormOpen] = useState(false);

  const [editingId, setEditingId] =
    useState<string | null>(null);

  const [form, setForm] =
    useState<PlanForm>(blankForm);

  const [deleteConfirmId, setDeleteConfirmId] =
    useState<string | null>(null);

  const [acknowledged, setAcknowledged] =
    useState<Record<string, boolean>>({});

  // =====================================
  // LOAD DATA PLANS
  // =====================================

  const loadPlans = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const { data, error: rpcError } =
        await supabase.rpc(
          "get_brandsub_owner_data_plans",
          {
            p_business_id: businessId,
          }
        );

      if (rpcError) {
        throw rpcError;
      }

      if (!Array.isArray(data)) {
        throw new Error(
          "Invalid data plans response."
        );
      }

      const next = (
        data as unknown as DataPlan[]
      ).filter(
        (item) =>
          item &&
          typeof item.id === "string" &&
          typeof item.plan_name === "string" &&
          [
            "mtn",
            "airtel",
            "glo",
            "9mobile",
          ].includes(item.network_code)
      );

      const nextDrafts: Record<string, Draft> = {};

      for (const item of next) {
        nextDrafts[item.id] = {
          selling_price: numberText(
            item.selling_price
          ),
          is_enabled: item.is_enabled === true,
        };
      }

      setPlans(next);
      setDrafts(nextDrafts);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load data plans."
      );
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => {
    void loadPlans();
  }, [loadPlans]);

  // =====================================
  // SEARCH AND NETWORK FILTER
  // =====================================

  const filteredPlans = useMemo(() => {
    const query = search.trim().toLowerCase();

    return plans.filter((plan) => {
      const networkMatches =
        network === "all" ||
        plan.network_code === network;

      const searchMatches =
        !query ||
        [
          plan.plan_name,
          plan.plan_type,
          plan.provider_code,
          plan.provider_plan_id,
          plan.validity ?? "",
        ]
          .join(" ")
          .toLowerCase()
          .includes(query);

      return networkMatches && searchMatches;
    });
  }, [network, plans, search]);

  // =====================================
  // COUNTERS
  // =====================================

  const providerVerifiedCount = plans.filter(
    (plan) =>
      plan.provider_verified_at !== null
  ).length;

  const confirmedCount = plans.filter(
    (plan) =>
      plan.manual_confirmed_at !== null
  ).length;

  const enabledCount = plans.filter(
    (plan) => plan.is_enabled
  ).length;

  // =====================================
  // CREATE FORM
  // =====================================

  function startCreate() {
    setForm(blankForm());
    setEditingId(null);
    setFormOpen(true);
    setError("");
    setSuccess("");
    setDeleteConfirmId(null);
  }

  // =====================================
  // EDIT FORM
  // =====================================

  function startEdit(plan: DataPlan) {
    setForm({
      provider_code: plan.provider_code,
      network_code: plan.network_code,
      provider_plan_id: plan.provider_plan_id,
      plan_name: plan.plan_name,
      plan_type: plan.plan_type || "SME",
      validity: plan.validity || "1-month",
      provider_price: numberText(
        plan.provider_price
      ),
      selling_price: numberText(
        plan.selling_price
      ),
    });

    setEditingId(plan.id);
    setFormOpen(true);
    setError("");
    setSuccess("");
    setDeleteConfirmId(null);
  }

  function setField<K extends keyof PlanForm>(
    field: K,
    value: PlanForm[K]
  ) {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  }

  // =====================================
  // SAVE NEW OR EDITED PLAN
  // =====================================

  async function saveForm(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (busy || loading) {
      return;
    }

    const providerCost = moneyInput(
      form.provider_price
    );

    const sellingPrice = moneyInput(
      form.selling_price
    );

    if (
      providerCost === null ||
      sellingPrice === null
    ) {
      setError(
        "Enter valid provider and selling prices (up to two decimal places)."
      );
      return;
    }

    if (sellingPrice < providerCost) {
      setError(
        "Selling price cannot be lower than provider cost."
      );
      return;
    }

    if (
      !form.provider_plan_id.trim() ||
      !form.plan_name.trim() ||
      !form.plan_type.trim() ||
      !form.validity.trim()
    ) {
      setError("Complete every plan field.");
      return;
    }

    setBusy(true);
    setError("");
    setSuccess("");

    try {
      const action = editingId
        ? "update"
        : "create";

      const { data, error: rpcError } =
        await supabase.rpc(
          "manage_brandsub_manual_data_plan",
          {
            p_business_id: businessId,
            p_action: action,
            p_plan_id: editingId,
            p_provider_code: form.provider_code,
            p_network_code: form.network_code,
            p_provider_plan_id:
              form.provider_plan_id.trim(),
            p_plan_name: form.plan_name.trim(),
            p_plan_type: form.plan_type.trim(),
            p_validity: form.validity.trim(),
            p_provider_price: providerCost,
            p_selling_price: sellingPrice,
          }
        );

      if (rpcError) {
        throw rpcError;
      }

      responseConfirmed(data, action);

      setFormOpen(false);
      setEditingId(null);

      await loadPlans();

      setSuccess(
        action === "create"
          ? "Data plan added successfully. Confirm the cost before enabling it."
          : "Data plan updated. Cost confirmation and enabled status have been reset."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save data plan."
      );
    } finally {
      setBusy(false);
    }
  }

  // =====================================
  // CONFIRM MANUAL PROVIDER COST
  // =====================================

  async function confirmCost(plan: DataPlan) {
    if (
      busy ||
      !acknowledged[plan.id]
    ) {
      return;
    }

    setBusy(true);
    setError("");
    setSuccess("");

    try {
      const { data, error: rpcError } =
        await supabase.rpc(
          "manage_brandsub_manual_data_plan",
          {
            p_business_id: businessId,
            p_action: "confirm",
            p_plan_id: plan.id,
          }
        );

      if (rpcError) {
        throw rpcError;
      }

      responseConfirmed(
        data,
        "confirm",
        plan.id
      );

      setAcknowledged((previous) => ({
        ...previous,
        [plan.id]: false,
      }));

      await loadPlans();

      setSuccess(
        `${plan.plan_name}: manual cost confirmation saved. You may now enable the plan.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to confirm plan cost."
      );
    } finally {
      setBusy(false);
    }
  }

  // =====================================
  // DELETE DATA PLAN
  // =====================================

  async function deletePlan(plan: DataPlan) {
    if (
      busy ||
      plan.is_enabled
    ) {
      return;
    }

    if (deleteConfirmId !== plan.id) {
      setDeleteConfirmId(plan.id);
      setError("");
      setSuccess("");
      return;
    }

    setBusy(true);
    setError("");
    setSuccess("");

    try {
      const { data, error: rpcError } =
        await supabase.rpc(
          "manage_brandsub_manual_data_plan",
          {
            p_business_id: businessId,
            p_action: "delete",
            p_plan_id: plan.id,
          }
        );

      if (rpcError) {
        throw rpcError;
      }

      responseConfirmed(
        data,
        "delete",
        plan.id
      );

      setDeleteConfirmId(null);

      await loadPlans();

      setSuccess(
        "Data plan deleted successfully."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to delete data plan."
      );
    } finally {
      setBusy(false);
    }
  }

  // =====================================
  // EDIT SELLING PRICE / ENABLE STATUS
  // =====================================

  function updateDraft(
    planId: string,
    changes: Partial<Draft>
  ) {
    setDrafts((previous) => ({
      ...previous,
      [planId]: {
        ...previous[planId],
        ...changes,
      },
    }));

    setSuccess("");
  }

  // =====================================
  // SAVE SELLING PRICE / STATUS
  // =====================================

  async function savePricing(plan: DataPlan) {
    if (busy) {
      return;
    }

    const draft = drafts[plan.id];

    if (!draft) {
      return;
    }

    const sellingPrice = moneyInput(
      draft.selling_price
    );

    if (sellingPrice === null) {
      setError(
        "Enter a valid selling price with up to two decimal places."
      );
      return;
    }

    if (
      draft.is_enabled &&
      !(
        plan.provider_verified_at ||
        (
          plan.catalog_source === "manual" &&
          plan.manual_confirmed_at
        )
      )
    ) {
      setError(
        "Confirm the manual provider cost before enabling this plan."
      );
      return;
    }

    if (
      draft.is_enabled &&
      plan.provider_price !== null &&
      sellingPrice < Number(
        plan.provider_price
      )
    ) {
      setError(
        "Selling price cannot be lower than provider cost."
      );
      return;
    }

    setBusy(true);
    setError("");
    setSuccess("");

    try {
      const { data, error: rpcError } =
        await supabase.rpc(
          "save_brandsub_data_plan_pricing",
          {
            p_business_id: businessId,
            p_plan_id: plan.id,
            p_selling_price: sellingPrice,
            p_is_enabled: draft.is_enabled,
          }
        );

      if (rpcError) {
        throw rpcError;
      }

      const result = data as unknown as {
        success?: boolean;
        plan_id?: string;
      } | null;

      if (
        result?.success !== true ||
        result.plan_id !== plan.id
      ) {
        throw new Error(
          "The server did not confirm the pricing update."
        );
      }

      await loadPlans();

      setSuccess(
        `${plan.plan_name}: pricing and status saved successfully.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to save pricing."
      );
    } finally {
      setBusy(false);
    }
  }

  // =====================================
  // MAIN UI
  // =====================================

  return (
    <div className="dp-page">

      {/* HEADER */}

      <div className="dp-header">
        <div>
          <h2>Data Plans Management</h2>

          <p>
            Add, edit, price, enable or remove
            data plans for your business.
          </p>
        </div>

        <div className="dp-header-actions">
          <button
            type="button"
            className="dp-add"
            onClick={startCreate}
            disabled={busy || loading}
          >
            + Add Data Plan
          </button>

          <button
            type="button"
            className="dp-refresh"
            onClick={() => void loadPlans()}
            disabled={loading || busy}
          >
            Refresh Plans
          </button>
        </div>
      </div>

      {/* NOTICE */}

      <div className="dp-notice">
        Plans are maintained manually. Confirm
        the provider plan ID and cost yourself
        before enabling a plan.

        Manual confirmation is not live
        verification by MKKdata or SMEPlug.
        Eligible enabled plans appear in your customer app. Use Data Purchases above to enable buying.
      </div>

      {/* SUMMARY */}

      <div className="dp-summary">

        <div className="dp-stat">
          <span>Total Plans</span>
          <strong>{plans.length}</strong>
        </div>

        <div className="dp-stat">
          <span>Provider Verified</span>
          <strong>{providerVerifiedCount}</strong>
        </div>

        <div className="dp-stat">
          <span>Manually Confirmed</span>
          <strong>{confirmedCount}</strong>
        </div>

        <div className="dp-stat">
          <span>Enabled Plans</span>
          <strong>{enabledCount}</strong>
        </div>

      </div>

      {/* MESSAGES */}

      {error && (
        <div className="dp-error" role="alert">
          {error}
        </div>
      )}

      {success && (
        <div className="dp-success" role="status">
          {success}
        </div>
      )}

      {/* =====================================
          ADD / EDIT DATA PLAN FORM
      ===================================== */}

      {formOpen && (
        <section className="dp-form-card">

          <div className="dp-form-heading">
            <h3>
              {editingId
                ? "Edit Data Plan"
                : "Add Data Plan"}
            </h3>

            <button
              type="button"
              className="dp-cancel"
              onClick={() => {
                setFormOpen(false);
                setEditingId(null);
              }}
              disabled={busy}
            >
              Close
            </button>
          </div>

          <form
            onSubmit={(event) =>
              void saveForm(event)
            }
            className="dp-form-grid"
          >

            {/* PROVIDER */}

            <label>
              Provider

              <select
                value={form.provider_code}
                disabled={busy}
                onChange={(event) =>
                  setField(
                    "provider_code",
                    event.target.value as ProviderCode
                  )
                }
              >
                <option value="mkkdata">
                  MKKdata
                </option>

                <option value="smeplug">
                  SMEPlug
                </option>
              </select>
            </label>

            {/* NETWORK */}

            <label>
              Network

              <select
                value={form.network_code}
                disabled={busy}
                onChange={(event) =>
                  setField(
                    "network_code",
                    event.target.value as NetworkCode
                  )
                }
              >
                <option value="mtn">MTN</option>
                <option value="airtel">Airtel</option>
                <option value="glo">Glo</option>
                <option value="9mobile">9mobile</option>
              </select>
            </label>

            {/* PLAN ID */}

            <label>
              Provider Plan ID

              <input
                value={form.provider_plan_id}
                onChange={(event) =>
                  setField(
                    "provider_plan_id",
                    event.target.value
                  )
                }
                maxLength={120}
                placeholder="e.g. 19"
                required
                disabled={busy}
              />
            </label>

            {/* PLAN NAME */}

            <label>
              Plan Name / Size

              <input
                value={form.plan_name}
                onChange={(event) =>
                  setField(
                    "plan_name",
                    event.target.value
                  )
                }
                maxLength={160}
                placeholder="e.g. 1GB"
                required
                disabled={busy}
              />
            </label>

            {/* PLAN TYPE */}

            <label>
              Plan Type

              <input
                value={form.plan_type}
                onChange={(event) =>
                  setField(
                    "plan_type",
                    event.target.value
                  )
                }
                maxLength={80}
                placeholder="e.g. SME or GIFTING"
                required
                disabled={busy}
              />
            </label>

            {/* VALIDITY */}

            <label>
              Validity

              <input
                value={form.validity}
                onChange={(event) =>
                  setField(
                    "validity",
                    event.target.value
                  )
                }
                maxLength={80}
                placeholder="e.g. 1-week"
                required
                disabled={busy}
              />
            </label>

            {/* PROVIDER COST */}

            <label>
              Provider Cost (NGN)

              <input
                type="number"
                min="0.01"
                max="9999999999.99"
                step="0.01"
                value={form.provider_price}
                onChange={(event) =>
                  setField(
                    "provider_price",
                    event.target.value
                  )
                }
                required
                disabled={busy}
                placeholder="e.g. 370"
              />
            </label>

            {/* SELLING PRICE */}

            <label>
              Selling Price (NGN)

              <input
                type="number"
                min="0.01"
                max="9999999999.99"
                step="0.01"
                value={form.selling_price}
                onChange={(event) =>
                  setField(
                    "selling_price",
                    event.target.value
                  )
                }
                required
                disabled={busy}
                placeholder="e.g. 420"
              />
            </label>

            {/* FORM BUTTONS */}

            <div className="dp-form-actions">

              <button
                type="submit"
                className="dp-add"
                disabled={busy}
              >
                {busy
                  ? "Saving..."
                  : editingId
                    ? "Update Data Plan"
                    : "Add Plan"}
              </button>

              <button
                type="button"
                className="dp-cancel"
                onClick={() => {
                  setFormOpen(false);
                  setEditingId(null);
                }}
                disabled={busy}
              >
                Cancel
              </button>

            </div>
          </form>

          <p className="dp-form-footnote">
            New or edited plans start as Disabled
            and require a fresh manual cost confirmation.
          </p>

        </section>
      )}

      {/* =====================================
          NETWORK FILTERS
      ===================================== */}

      <div className="dp-filter-panel">

        <div className="dp-network-tabs">
          {NETWORKS.map((item) => (
            <button
              type="button"
              key={item.code}
              className={
                network === item.code
                  ? "dp-tab dp-tab-active"
                  : "dp-tab"
              }
              onClick={() =>
                setNetwork(item.code)
              }
            >
              {item.label}
            </button>
          ))}
        </div>

        <input
          type="search"
          className="dp-search"
          placeholder="Search by plan, ID or provider..."
          value={search}
          onChange={(event) =>
            setSearch(event.target.value)
          }
        />

      </div>

      {/* =====================================
          DATA PLANS LIST
      ===================================== */}

      {loading ? (
        <div className="dp-empty">
          Loading data plans...
        </div>
      ) : plans.length === 0 ? (
        <div className="dp-empty">
          <h3>No Data Plans Yet</h3>

          <p>
            Click Add Data Plan to create
            your first plan manually.
          </p>
        </div>
      ) : filteredPlans.length === 0 ? (
        <div className="dp-empty">
          <h3>No Matching Plans</h3>

          <p>
            Try another network or search term.
          </p>
        </div>
      ) : (
        <div className="dp-plan-list">

          {filteredPlans.map((plan) => {
            const draft =
              drafts[plan.id] ?? {
                selling_price: numberText(
                  plan.selling_price
                ),
                is_enabled: plan.is_enabled,
              };

            const canEnable =
              plan.provider_verified_at !== null ||
              (
                plan.catalog_source === "manual" &&
                plan.manual_confirmed_at !== null
              );

            const changed =
              draft.selling_price !==
                numberText(plan.selling_price) ||
              draft.is_enabled !== plan.is_enabled;

            return (
              <article
                key={plan.id}
                className="dp-plan-card"
              >

                {/* PLAN HEADER */}

                <div className="dp-plan-top">
                  <div>
                    <span className="dp-network">
                      {
                        NETWORK_LABELS[
                          plan.network_code
                        ]
                      }
                    </span>

                    <h3>{plan.plan_name}</h3>

                    <p>
                      {plan.plan_type}

                      {plan.validity
                        ? ` • ${plan.validity}`
                        : ""}
                    </p>
                  </div>

                  <span
                    className={
                      canEnable
                        ? "dp-status dp-verified"
                        : "dp-status dp-pending"
                    }
                  >
                    {plan.provider_verified_at
                      ? "Provider Verified"
                      : plan.manual_confirmed_at
                        ? "Manually Confirmed"
                        : "Not Confirmed"}
                  </span>
                </div>

                {/* PLAN DETAILS */}

                <div className="dp-plan-details">

                  <div>
                    <span>Provider</span>

                    <strong>
                      {plan.provider_code.toUpperCase()}
                    </strong>
                  </div>

                  <div>
                    <span>Provider Plan ID</span>

                    <strong>
                      {plan.provider_plan_id}
                    </strong>
                  </div>

                  <div>
                    <span>Entered Provider Cost</span>

                    <strong>
                      {money(plan.provider_price)}
                    </strong>
                  </div>

                  <div>
                    <span>Catalog Source</span>

                    <strong>
                      {plan.catalog_source === "manual"
                        ? "Manual"
                        : plan.catalog_source === "provider_sync"
                          ? "Provider Sync"
                          : "Reference"}
                    </strong>
                  </div>

                </div>

                {/* MANUAL COST CONFIRMATION */}

                {plan.catalog_source === "manual" &&
                  !canEnable && (
                    <div className="dp-confirm-panel">

                      <label className="dp-confirm-label">

                        <input
                          type="checkbox"
                          checked={Boolean(
                            acknowledged[plan.id]
                          )}
                          disabled={busy}
                          onChange={(event) =>
                            setAcknowledged(
                              (previous) => ({
                                ...previous,
                                [plan.id]:
                                  event.target.checked,
                              })
                            )
                          }
                        />

                        I checked the Plan ID and provider
                        cost against my provider account.
                      </label>

                      <button
                        type="button"
                        className="dp-confirm-btn"
                        disabled={
                          busy ||
                          !acknowledged[plan.id]
                        }
                        onClick={() =>
                          void confirmCost(plan)
                        }
                      >
                        Confirm Manual Cost
                      </button>

                    </div>
                  )}

                {/* SELLING PRICE AND ENABLE */}

                <div className="dp-plan-edit">

                  <div className="dp-price-field">
                    <label
                      htmlFor={`selling-${plan.id}`}
                    >
                      Selling Price (NGN)
                    </label>

                    <input
                      id={`selling-${plan.id}`}
                      type="number"
                      min="0.01"
                      step="0.01"
                      value={draft.selling_price}
                      disabled={busy}
                      onChange={(event) =>
                        updateDraft(plan.id, {
                          selling_price:
                            event.target.value,
                        })
                      }
                    />
                  </div>

                  <label className="dp-toggle">
                    <input
                      type="checkbox"
                      checked={draft.is_enabled}
                      disabled={
                        busy ||
                        (
                          !canEnable &&
                          !draft.is_enabled
                        )
                      }
                      onChange={(event) =>
                        updateDraft(plan.id, {
                          is_enabled:
                            event.target.checked,
                        })
                      }
                    />

                    {draft.is_enabled
                      ? "Enabled"
                      : "Disabled"}
                  </label>

                  <button
                    type="button"
                    className="dp-save"
                    disabled={busy || !changed}
                    onClick={() =>
                      void savePricing(plan)
                    }
                  >
                    {busy
                      ? "Processing..."
                      : changed
                        ? "Save Price & Status"
                        : "Saved"}
                  </button>

                </div>

                {/* EDIT AND DELETE BUTTONS */}

                <div className="dp-card-actions">

                  <button
                    type="button"
                    className="dp-secondary"
                    disabled={busy}
                    onClick={() =>
                      startEdit(plan)
                    }
                  >
                    Edit Plan Details
                  </button>

                  <button
                    type="button"
                    className="dp-danger"
                    disabled={
                      busy ||
                      plan.is_enabled
                    }
                    onClick={() =>
                      void deletePlan(plan)
                    }
                  >
                    {deleteConfirmId === plan.id
                      ? "Confirm Delete"
                      : "Delete Plan"}
                  </button>

                  {deleteConfirmId === plan.id && (
                    <button
                      type="button"
                      className="dp-cancel"
                      disabled={busy}
                      onClick={() =>
                        setDeleteConfirmId(null)
                      }
                    >
                      Cancel
                    </button>
                  )}

                </div>

                {deleteConfirmId === plan.id && (
                  <p className="dp-delete-warning">
                    This permanently deletes the plan.
                    Click Confirm Delete to proceed.
                  </p>
                )}

              </article>
            );
          })}

        </div>
      )}

    </div>
  );
}
