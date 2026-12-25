import React, { createContext, useCallback, useContext, useState } from "react";
import "./Confirm.css";
import { useLanguage } from "../context/LanguageContext";
import {useDialogFocus} from "../hooks/useDialogFocus";

const ConfirmContext = createContext(null);

export function useConfirm() {
  const context = useContext(ConfirmContext);

  if (!context) {
    throw new Error("useConfirm must be used inside ConfirmProvider");
  }

  return context;
}

function ConfirmProvider({ children }) {
  const { lang } = useLanguage(), sq = lang === "sq";
  const [dialog, setDialog] = useState(null);

  const confirm = useCallback((options = {}) => {
    return new Promise((resolve) => {
      setDialog({
        title: options.title || (sq ? "Je i sigurt?" : "Are you sure?"),
        message: options.message || (sq ? "Ky veprim nuk mund të kthehet." : "This action cannot be undone."),
        confirmText: options.confirmText || (sq ? "Konfirmo" : "Confirm"),
        cancelText: options.cancelText || (sq ? "Anulo" : "Cancel"),
        variant: options.variant || "danger",
        resolve,
      });
    });
  }, [sq]);

  const closeDialog = (result) => {
    if (dialog?.resolve) {
      dialog.resolve(result);
    }

    setDialog(null);
  };

  const modalRef = useDialogFocus(!!dialog, () => closeDialog(false));

  return (
    <ConfirmContext.Provider value={{ confirm }}>
      {children}

      {dialog && (
        <div className="confirm-overlay" onClick={() => closeDialog(false)}>
          <div
            className="confirm-modal" ref={modalRef} role="alertdialog" aria-modal="true" aria-labelledby="confirmation-title" aria-describedby="confirmation-description" tabIndex={-1}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="confirm-content">
              <h3 id="confirmation-title">{dialog.title}</h3>
              <p id="confirmation-description">{dialog.message}</p>
            </div>

            <div className="confirm-actions">
              <button
                type="button"
                className="confirm-cancel"
                onClick={() => closeDialog(false)}
              >
                {dialog.cancelText}
              </button>

              <button
                type="button"
                className={`confirm-button confirm-button-${dialog.variant}`}
                onClick={() => closeDialog(true)}
              >
                {dialog.confirmText}
              </button>
            </div>
          </div>
        </div>
      )}
    </ConfirmContext.Provider>
  );
}

export default ConfirmProvider;
