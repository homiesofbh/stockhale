"use client";

import type { Dispatch, FormEvent, RefObject, SetStateAction } from "react";
import { AccountForm } from "@/components/stockwell/forms/account-form";
import { AdjustmentForm } from "@/components/stockwell/forms/adjustment-form";
import { ContactForm } from "@/components/stockwell/forms/contact-form";
import { ExpenseForm } from "@/components/stockwell/forms/expense-form";
import { MovementsForm } from "@/components/stockwell/forms/movements-form";
import { PaymentForm } from "@/components/stockwell/forms/payment-form";
import { ProductForm } from "@/components/stockwell/forms/product-form";
import { ReturnForm } from "@/components/stockwell/forms/return-form";
import { TradeForm } from "@/components/stockwell/forms/trade-form";
import { InvoicePreview } from "@/components/stockwell/invoice-preview";
import { ProductDetailView } from "@/components/stockwell/views/product-detail-view";
import type { InvoicePaper } from "@/lib/stockwell/invoice-pdf";
import type {
  Contact,
  Expense,
  Line,
  Product,
  Store,
  Trade,
} from "@/lib/stockwell/model";
import type { getPaymentStatus } from "@/lib/stockwell/record-selectors";
import type { Workspace } from "@/lib/stockwell/workspace";
import type { Module } from "./navigation";
import { Badge, Field, Modal } from "./ui";

type Props = {
  account: Workspace;
  s: Store;
  module: Module;
  modal: string;
  modalModule: Module | null;
  error: string;
  saving: boolean;
  storageError: string;
  query: string;
  editProduct: Product | null;
  detailProduct: Product | null;
  editContact: Contact | null;
  editExpense: Expense | null;
  detailContact: Contact | null;
  invoice: Trade | null;
  paper: InvoicePaper;
  pdfBusy: boolean;
  pdfError: string;
  lines: Line[];
  scan: string;
  discount: number;
  tax: number;
  billTotal: number;
  paymentKind: string;
  selectedContact: string;
  returnKind: string;
  selectedTrade: string;
  scanInput: RefObject<HTMLInputElement | null>;
  canAccess: (name: string) => boolean;
  closeModal: () => void;
  setModal: Dispatch<SetStateAction<string>>;
  setModule: Dispatch<SetStateAction<Module>>;
  setReport: Dispatch<SetStateAction<string>>;
  setReportProduct: Dispatch<SetStateAction<string>>;
  setDetailContact: Dispatch<SetStateAction<Contact | null>>;
  setEditExpense: Dispatch<SetStateAction<Expense | null>>;
  setInvoice: Dispatch<SetStateAction<Trade | null>>;
  setPaper: Dispatch<SetStateAction<InvoicePaper>>;
  setScan: Dispatch<SetStateAction<string>>;
  setLines: Dispatch<SetStateAction<Line[]>>;
  setDiscount: Dispatch<SetStateAction<number>>;
  setTax: Dispatch<SetStateAction<number>>;
  setPaymentKind: Dispatch<SetStateAction<string>>;
  setSelectedContact: Dispatch<SetStateAction<string>>;
  setReturnKind: Dispatch<SetStateAction<string>>;
  setSelectedTrade: Dispatch<SetStateAction<string>>;
  setQuery: Dispatch<SetStateAction<string>>;
  setFrom: Dispatch<SetStateAction<string>>;
  setTo: Dispatch<SetStateAction<string>>;
  submit: (
    e: FormEvent<HTMLFormElement>,
    fn: (data: FormData) => void | Promise<void>,
  ) => void;
  text: (f: FormData, key: string) => string;
  num: (f: FormData, key: string) => number;
  commit: (next: Store, message: string) => void;
  commitInline: (next: Store, message: string, targetModule?: Module) => void;
  pName: (id: string) => string;
  cName: (id: string, supplier?: boolean) => string;
  paymentStatus: (trade: Trade) => ReturnType<typeof getPaymentStatus>;
  openPartyEntries: (kind: "Customer" | "Supplier", contactId: string) => void;
  scanProduct: (code?: string) => string | false | void;
  addLine: (id: string) => void;
  addProductFromPurchase: (product: Product, opening: number) => Promise<Store>;
  addSupplierFromPurchase: (supplier: Contact) => void;
  addCustomerFromBill: (customer: Contact) => void;
  saveInvoicePdf: () => Promise<void>;
};

export function WorkspaceModals({
  account,
  s,
  module,
  modal,
  modalModule,
  error,
  saving,
  query,
  editProduct,
  detailProduct,
  editContact,
  editExpense,
  detailContact,
  invoice,
  paper,
  pdfBusy,
  pdfError,
  lines,
  scan,
  discount,
  tax,
  billTotal,
  paymentKind,
  selectedContact,
  returnKind,
  selectedTrade,
  scanInput,
  canAccess,
  closeModal,
  setModal,
  setModule,
  setReport,
  setReportProduct,
  setDetailContact,
  setEditExpense,
  setInvoice,
  setPaper,
  setScan,
  setLines,
  setDiscount,
  setTax,
  setPaymentKind,
  setSelectedContact,
  setReturnKind,
  setSelectedTrade,
  setQuery,
  setFrom,
  setTo,
  submit,
  text,
  num,
  commit,
  commitInline,
  pName,
  cName,
  paymentStatus,
  openPartyEntries,
  scanProduct,
  addLine,
  addProductFromPurchase,
  addSupplierFromPurchase,
  addCustomerFromBill,
  saveInvoicePdf,
}: Props) {
  const modalTitle =
    modal === "Bill"
      ? "New customer bill"
      : modal === "Product"
        ? editProduct
          ? "Edit product"
          : "Add product"
        : modal === "Product details"
          ? detailProduct?.name || "Product details"
          : modal === "Contact"
            ? `${editContact ? "Edit" : "Add"} ${module === "Suppliers" ? "supplier" : "customer"}`
            : modal;

  return (
    <>
      {modal && modalModule && canAccess(modalModule) && (
        <Modal title={modalTitle} close={closeModal}>
          {error && (
            <div className="form-error" role="alert">
              {error}
            </div>
          )}
          {modal === "Product details" && detailProduct && (
            <ProductDetailView
              s={s}
              product={detailProduct}
              canAccessParty={(kind) =>
                canAccess(kind === "Supplier" ? "Suppliers" : "Customers")
              }
              openPartyEntries={openPartyEntries}
              openStockReport={
                canAccess("Reports")
                  ? () => {
                      setReport("Stock movement report");
                      setReportProduct(detailProduct.id);
                      setModule("Reports");
                      closeModal();
                    }
                  : undefined
              }
            />
          )}
          {modal === "Product" && (
            <ProductForm
              commitInline={(next, message) =>
                commitInline(next, message, "Inventory")
              }
              submit={submit}
              editProduct={editProduct}
              text={text}
              num={num}
              commit={commit}
              s={s}
              setModal={setModal}
            />
          )}
          {modal === "Head" && <AccountForm s={s} commit={commit} />}
          {["Category", "Expense category"].includes(modal) && (
            <>
              <div className="tag-list">
                {(modal === "Category" ? s.categories : s.expenseCategories).map(
                  (c) => (
                    <Badge key={c}>{c}</Badge>
                  ),
                )}
              </div>
              <form
                onSubmit={(e) =>
                  submit(e, (f) => {
                    const name = text(f, "name");
                    const key =
                      modal === "Category" ? "categories" : "expenseCategories";
                    if (
                      !name ||
                      s[key].some((x) => x.toLowerCase() === name.toLowerCase())
                    ) {
                      throw new Error("Enter a unique name.");
                    }
                    commit(
                      { ...s, [key]: [...s[key], name] },
                      `${modal} added.`,
                    );
                  })
                }
              >
                <Field label="Name">
                  <input name="name" required autoFocus />
                </Field>
                <div className="form-foot">
                  <button className="primary">Add {modal.toLowerCase()}</button>
                </div>
              </form>
            </>
          )}
          {modal === "Adjustment" && (
            <AdjustmentForm
              submit={submit}
              commit={commit}
              s={s}
              text={text}
              num={num}
            />
          )}
          {modal === "Movements" && <MovementsForm query={query} pName={pName} />}
          {modal === "Contact" && (
            <ContactForm
              submit={submit}
              editContact={editContact}
              text={text}
              num={num}
              module={module}
              commit={commit}
              s={s}
              detailContact={detailContact}
              setDetailContact={setDetailContact}
            />
          )}
          {(modal === "Purchase" || modal === "Bill") && (
            <TradeForm
              submit={submit}
              saving={saving}
              text={text}
              num={num}
              s={s}
              modal={modal}
              isOwner={account.member.role === "owner"}
              creator={{ id: account.member.id, name: account.member.name }}
              workspaceId={account.id}
              commit={async (next, message) => {
                commit(next, message);
                if (modal === "Bill") {
                  setQuery("");
                  setFrom("");
                  setTo("");
                }
              }}
              setInvoice={setInvoice}
              setPaper={setPaper}
              scanInput={scanInput}
              scan={scan}
              setScan={setScan}
              scanProduct={scanProduct}
              addLine={addLine}
              lines={lines}
              pName={pName}
              setLines={setLines}
              discount={discount}
              setDiscount={setDiscount}
              tax={tax}
              setTax={setTax}
              billTotal={billTotal}
              setModal={setModal}
              canAddSupplier={canAccess("Suppliers")}
              canAddProduct={canAccess("Purchases")}
              saveProductCategory={(next, message) =>
                commitInline(next, message, "Inventory")
              }
              addProduct={addProductFromPurchase}
              canAddCustomer={canAccess("Customers")}
              canChangeHead={account.member.role === "owner"}
              addSupplier={addSupplierFromPurchase}
              addCustomer={addCustomerFromBill}
            />
          )}
          {(modal === "Expense" || modal === "Edit expense") && (
            <ExpenseForm
              commitInline={async (next, message) =>
                commitInline(next, message, "Expenses")
              }
              actor={account.member}
              expense={
                modal === "Edit expense" ? editExpense || undefined : undefined
              }
              onSaved={() => {
                closeModal();
                setEditExpense(null);
              }}
              workspaceId={account.id}
              submit={submit}
              num={num}
              commit={async (next, message) => commit(next, message)}
              s={s}
              text={text}
            />
          )}
          {modal === "Payment" && (
            <PaymentForm
              submit={submit}
              commit={commit}
              s={s}
              text={text}
              paymentKind={paymentKind}
              selectedContact={selectedContact}
              num={num}
              setPaymentKind={setPaymentKind}
              setSelectedContact={setSelectedContact}
              setSelectedTrade={setSelectedTrade}
            />
          )}
          {modal === "Return" && (
            <ReturnForm
              submit={submit}
              commit={commit}
              s={s}
              text={text}
              returnKind={returnKind}
              selectedTrade={selectedTrade}
              setReturnKind={setReturnKind}
              setSelectedTrade={setSelectedTrade}
            />
          )}
        </Modal>
      )}
      {invoice &&
        (canAccess(invoice.number.startsWith("PUR") ? "Purchases" : "Billing") ||
          (!invoice.number.startsWith("PUR") && canAccess("Sales"))) && (
          <InvoicePreview
            setInvoice={setInvoice}
            paper={paper}
            setPaper={setPaper}
            pdfBusy={pdfBusy}
            saveInvoicePdf={saveInvoicePdf}
            pdfError={pdfError}
            invoice={invoice}
            cName={cName}
            s={s}
            paymentStatus={paymentStatus}
            pName={pName}
            preparedBy={
              invoice.createdByName ||
              account.members.find((member) => member.id === invoice.createdBy)
                ?.name ||
              "Not recorded"
            }
          />
        )}
    </>
  );
}
