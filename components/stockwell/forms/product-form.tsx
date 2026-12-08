"use client";
import { GlassSelect } from "@/components/stockwell/glass-select";
import { BarcodeInput } from "@/components/stockwell/barcode-input";
import { Field, ServerPagination, NumericInput} from "@/components/stockwell/ui";
import {
  saveProduct,
  availableUnits,
  uid,
  type Product,
  type Store,
} from "@/lib/stockwell/model";
import type { Dispatch, SetStateAction } from "react";
import { useState, type FormEvent } from "react";
import { useServerCollection } from "@/lib/stockwell/use-server-collection";
import { useRecoverableState } from "../ui-state-recovery";
type Props = {
  submit: (e: FormEvent<HTMLFormElement>, fn: (data: FormData) => void | Promise<void>) => void;
  editProduct: Product | null;
  text: (f: FormData, key: string) => string;
  num: (f: FormData, key: string) => number;
  commit: (next: Store, message: string) => void | Promise<void>;
  commitInline?: (next: Store, message: string) => void | Promise<void>;
  s: Store;
  setModal: Dispatch<SetStateAction<string>>;
};
export function ProductForm({
  submit,
  editProduct,
  text,
  num,
  commit,
  commitInline,
  s,
  setModal,
}: Props) {
  const defaultUnits = availableUnits(s.units, s.products.map(product => product.unit));
  const [unit, setUnit] = useRecoverableState("form.product.unit", editProduct?.unit || "piece");
  const [customUnit, setCustomUnit] = useRecoverableState("form.product.custom-unit", "");
  const [barcode, setBarcode] = useRecoverableState("form.product.barcode", editProduct?.barcode || "");
  const [category, setCategory] = useRecoverableState("form.product.category", editProduct?.category || s.categories[0] || "");
  const [newCategories, setNewCategories] = useRecoverableState<string[]>("form.product.new-categories", []);
  const [addingCategory, setAddingCategory] = useRecoverableState("form.product.adding-category", false);
  const [categoryName, setCategoryName] = useRecoverableState("form.product.category-name", "");
  const [categoryError, setCategoryError] = useState("");
  const categories = [...s.categories, ...newCategories.filter(name => !s.categories.some(existing => existing.toLowerCase() === name.toLowerCase()))];
  const [parentQuery, setParentQuery] = useRecoverableState("form.product.parent-query", "");
  const [parentId, setParentId] = useRecoverableState("form.product.parent", editProduct?.variantOf || "");
  const productsPage = useServerCollection<Product>({ collection: "products", query: parentQuery, pageSize: 25 });
  const selectedParent = s.products.find(product => product.id === parentId);
  const parentOptions = productsPage.records.filter(product => product.id !== editProduct?.id);
  if (selectedParent && !parentOptions.some(product => product.id === parentId)) parentOptions.unshift(selectedParent);
  const isCustomUnit = unit === "__custom__";
  const unitLocked = !!editProduct && (
    s.recipes.some(recipe => recipe.outputProductId === editProduct.id || recipe.ingredients.some(ingredient => ingredient.productId === editProduct.id)) ||
    s.productionRuns.some(run => run.outputProductId === editProduct.id || run.ingredients.some(ingredient => ingredient.productId === editProduct.id))
  );
  return (
    <form
      onSubmit={(e) =>
        submit(e, async (f) => {
          if (addingCategory) throw new Error("Add or cancel the new category before saving the product.");
          const p: Product = {
            id: editProduct?.id || uid(),
            name: text(f, "name"),
            sku: text(f, "sku"),
            barcode: text(f, "barcode"),
            unit: (isCustomUnit ? customUnit : unit).trim().toLowerCase() || "piece",
            category: text(f, "category"),
            cost: num(f, "cost"),
            price: num(f, "price"),
            low: num(f, "low"),
            maximum: num(f, "maximum") || undefined,
            color: text(f, "color"),
            gsm: num(f, "gsm") || undefined,
            packing: text(f, "packing"),
            store: text(f, "store"),
            size: text(f, "size"),
            active: !editProduct || f.has("active"),
            variantOf: text(f, "variantOf") || undefined,
          };
          const next = saveProduct({ ...s, categories }, p, num(f, "opening"));
          const units = next.units || defaultUnits;
          const matchingUnit = units.find(existing => existing.trim().toLowerCase() === p.unit);
          await commit(
            p.unit && !matchingUnit ? { ...next, units: [...units, p.unit] } : next,
            "Product saved.",
          );
        })
      }
    >
      <div className="field">
        <span>Barcode (optional)</span>
        <BarcodeInput name="barcode" value={barcode} onChange={setBarcode} onScan={setBarcode} label="Product barcode" />
      </div>
      <div className="form-grid">
        <div className="form-wide">
        <Field label="Product name">
          <input
            name="name"
            required
            defaultValue={editProduct?.name}
          />
        </Field>
        </div>
        <Field label="Category">
          <div className="server-select-field">
          <GlassSelect aria-label="Category" name="category" value={category} onValueChange={setCategory}>
            {categories.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </GlassSelect>
          {!addingCategory && <button type="button" className="link" onClick={() => { setAddingCategory(true); setCategoryError(""); }}>+ Add category</button>}
          {addingCategory && <div className="inline-category-editor">
            <input aria-label="New category name" value={categoryName} onChange={event => setCategoryName(event.target.value)} placeholder="Category name" maxLength={100} onKeyDown={event => {
              if (event.key === "Enter") { event.preventDefault(); event.currentTarget.parentElement?.querySelector<HTMLButtonElement>("button")?.click(); }
            }} />
            <button type="button" className="secondary-button" onClick={() => {
              const name = categoryName.trim();
              if (!name) { setCategoryError("Enter a category name."); return; }
              const existing = categories.find(value => value.toLowerCase() === name.toLowerCase());
              if (!existing) {
                try {
                  if (commitInline) commitInline({ ...s, categories: [...s.categories, name] }, "Category added.");
                  else setNewCategories(values => [...values, name]);
                } catch (error) { setCategoryError(error instanceof Error ? error.message : "Could not add category."); return; }
              }
              setCategory(existing || name);
              setAddingCategory(false); setCategoryName(""); setCategoryError("");
            }}>Add category</button>
            <button type="button" className="link" onClick={() => { setAddingCategory(false); setCategoryName(""); setCategoryError(""); }}>Cancel</button>
            {categoryError && <p className="form-error" role="alert">{categoryError}</p>}
          </div>}
          </div>
        </Field>
        <Field label="SKU / Item code">
          <input name="sku" required defaultValue={editProduct?.sku} />
        </Field>
        <Field label="Measurement unit">
          <GlassSelect name="unit" value={unit} onValueChange={setUnit} disabled={unitLocked}>
            {defaultUnits.map((value) => <option key={value}>{value}</option>)}
            {editProduct?.unit && !defaultUnits.includes(editProduct.unit) && <option>{editProduct.unit}</option>}
            <option value="__custom__">Add custom UOM…</option>
          </GlassSelect>
        </Field>
        {unitLocked && <p className="field-help form-wide">This unit is used by a saved recipe or production record, so it cannot be changed. Create a new product if the measurement unit needs to change.</p>}
        {isCustomUnit && <Field label="Custom UOM"><input name="customUnit" value={customUnit} onChange={(e) => setCustomUnit(e.target.value)} placeholder="e.g. roll, set, bundle" maxLength={40} required /></Field>}
        <Field label="Colour (optional)"><input name="color" maxLength={80} defaultValue={editProduct?.color || ""} /></Field>
        <Field label="GSM (optional)"><NumericInput name="gsm" min="0" step="0.01" defaultValue={editProduct?.gsm ?? ""} /></Field>
        <Field label="Packing (optional)"><input name="packing" maxLength={80} defaultValue={editProduct?.packing || ""} placeholder="e.g. 25 kg bag" /></Field>
        <Field label="Location / warehouse (optional)"><input name="store" maxLength={80} defaultValue={editProduct?.store || ""} /></Field>
        <Field label="Size (optional)"><input name="size" maxLength={80} defaultValue={editProduct?.size || ""} /></Field>
        <Field label="Variant parent (optional)">
          <div className="server-select-field">
            <input type="search" aria-label="Search variant parents" placeholder="Search products…" value={parentQuery} onChange={event => setParentQuery(event.target.value)} />
            <GlassSelect name="variantOf" value={parentId} onValueChange={setParentId}>
              <option value="">Standalone product</option>
              {parentOptions.map(product => <option key={product.id} value={product.id}>{product.name} · {product.sku}</option>)}
            </GlassSelect>
            <ServerPagination page={productsPage.page} pageCount={productsPage.pageCount} count={productsPage.count} pageSize={productsPage.pageSize} setPage={productsPage.setPage} />
          </div>
        </Field>
        <Field label="Cost price (PKR)">
          <NumericInput
            name="cost"
            min="0"
            step="0.01"
            required
            defaultValue={editProduct?.cost || 0}
          />
        </Field>
        <Field label="Selling price (PKR)">
          <NumericInput
            name="price"
            min="0"
            step="0.01"
            required
            defaultValue={editProduct?.price || 0}
          />
        </Field>
        <div className={editProduct ? "form-wide" : undefined}>
        <Field label="Low-stock threshold">
          <NumericInput
            name="low"
            min="0"
            step="0.001"
            required
            defaultValue={editProduct?.low ?? 5}
          />
        </Field>
        </div>
        <Field label="Maximum stock (optional)">
          <NumericInput name="maximum" min="0" step="0.001" defaultValue={editProduct?.maximum ?? ""} />
        </Field>
        {!editProduct && (
          <Field label="Opening stock">
            <NumericInput
              name="opening"
              min="0"
              step="0.001"
              defaultValue="0"
            />
          </Field>
        )}
      </div>
      <p className="form-hint">
        Stock changes after creation are recorded through purchases, billing,
        returns, or stock adjustments.
      </p>
      {editProduct && <label className="checkbox-row"><input name="active" type="checkbox" defaultChecked={editProduct.active !== false} /> Active product</label>}
      <div className="form-foot">
        <button
          type="button"
          className="secondary-button"
          onClick={() => setModal("")}
        >
          Cancel
        </button>
        <button className="primary">Save product</button>
      </div>
    </form>
  );
}
