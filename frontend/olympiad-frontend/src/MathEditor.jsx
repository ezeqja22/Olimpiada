import React, { useState, useRef } from 'react';
import { InlineMath } from 'react-katex';
import 'katex/dist/katex.min.css';
import Dialog from './components/Dialog';
import { useLanguage } from './context/LanguageContext';
import './MathEditor.css';

const MathEditor = ({ isOpen, onClose, onInsert, initialValue = "" }) => {
  const { lang } = useLanguage();
  const t = (sq, en) => (lang === 'sq' ? sq : en);
  const [activeTab, setActiveTab] = useState('basic');
  const [mathInput, setMathInput] = useState(initialValue || "$");
  const textareaRef = useRef(null);

  const symbolCategories = {
    basic: {
      name: t('Bazë', 'Basic'),
      symbols: [
        { symbol: '+', latex: '+' },
        { symbol: '-', latex: '-' },
        { symbol: '×', latex: '\\times' },
        { symbol: '÷', latex: '\\div' },
        { symbol: '=', latex: '=' },
        { symbol: '≠', latex: '\\neq' },
        { symbol: '<', latex: '<' },
        { symbol: '>', latex: '>' },
        { symbol: '≤', latex: '\\leq' },
        { symbol: '≥', latex: '\\geq' },
        { symbol: '±', latex: '\\pm' },
        { symbol: '∓', latex: '\\mp' },
        { symbol: '∞', latex: '\\infty' },
        { symbol: '∅', latex: '\\emptyset' }
      ]
    },
    fractions: {
      name: t('Thyesa', 'Fractions'),
      symbols: [
        { symbol: '½', latex: '\\frac{1}{2}' },
        { symbol: '⅓', latex: '\\frac{1}{3}' },
        { symbol: '¼', latex: '\\frac{1}{4}' },
        { symbol: '⅔', latex: '\\frac{2}{3}' },
        { symbol: '¾', latex: '\\frac{3}{4}' },
        { symbol: 'Fraction', latex: '\\frac{}{}', template: true },
        { symbol: 'Mixed', latex: '\\frac{}{} \\frac{}{}', template: true }
      ]
    },
    powers: {
      name: t('Fuqi dhe rrënjë', 'Powers'),
      symbols: [
        { symbol: 'x²', latex: 'x^2' },
        { symbol: 'x³', latex: 'x^3' },
        { symbol: 'xⁿ', latex: 'x^n' },
        { symbol: '√', latex: '\\sqrt{}', template: true },
        { symbol: '∛', latex: '\\sqrt[3]{}', template: true },
        { symbol: '∜', latex: '\\sqrt[4]{}', template: true },
        { symbol: 'x₁', latex: 'x_1' },
        { symbol: 'x₂', latex: 'x_2' }
      ]
    },
    integrals: {
      name: t('Integrale', 'Integrals'),
      symbols: [
        { symbol: '∫', latex: '\\int' },
        { symbol: '∬', latex: '\\iint' },
        { symbol: '∭', latex: '\\iiint' },
        { symbol: '∮', latex: '\\oint' },
        { symbol: '∫₀^∞', latex: '\\int_0^{\\infty}', template: true },
        { symbol: '∫_a^b', latex: '\\int_a^b', template: true }
      ]
    },
    derivatives: {
      name: t('Derivate', 'Derivatives'),
      symbols: [
        { symbol: '∂', latex: '\\partial' },
        { symbol: 'd/dx', latex: '\\frac{d}{dx}', template: true },
        { symbol: 'd²/dx²', latex: '\\frac{d^2}{dx^2}', template: true },
        { symbol: '∂/∂x', latex: '\\frac{\\partial}{\\partial x}', template: true },
        { symbol: '∇', latex: '\\nabla' },
        { symbol: 'Δ', latex: '\\Delta' }
      ]
    },
    greek: {
      name: t('Shkronja greke', 'Greek'),
      symbols: [
        { symbol: 'α', latex: '\\alpha' },
        { symbol: 'β', latex: '\\beta' },
        { symbol: 'γ', latex: '\\gamma' },
        { symbol: 'δ', latex: '\\delta' },
        { symbol: 'ε', latex: '\\varepsilon' },
        { symbol: 'ζ', latex: '\\zeta' },
        { symbol: 'η', latex: '\\eta' },
        { symbol: 'θ', latex: '\\theta' },
        { symbol: 'λ', latex: '\\lambda' },
        { symbol: 'μ', latex: '\\mu' },
        { symbol: 'π', latex: '\\pi' },
        { symbol: 'σ', latex: '\\sigma' },
        { symbol: 'τ', latex: '\\tau' },
        { symbol: 'φ', latex: '\\phi' },
        { symbol: 'ψ', latex: '\\psi' },
        { symbol: 'ω', latex: '\\omega' }
      ]
    },
    sets: {
      name: t('Bashkësi', 'Sets'),
      symbols: [
        { symbol: '∈', latex: '\\in' },
        { symbol: '∉', latex: '\\notin' },
        { symbol: '⊂', latex: '\\subset' },
        { symbol: '⊃', latex: '\\supset' },
        { symbol: '∪', latex: '\\cup' },
        { symbol: '∩', latex: '\\cap' },
        { symbol: 'ℝ', latex: '\\mathbb{R}' },
        { symbol: 'ℕ', latex: '\\mathbb{N}' },
        { symbol: 'ℤ', latex: '\\mathbb{Z}' },
        { symbol: 'ℚ', latex: '\\mathbb{Q}' },
        { symbol: 'ℂ', latex: '\\mathbb{C}' }
      ]
    },
    arrows: {
      name: t('Shigjeta', 'Arrows'),
      symbols: [
        { symbol: '→', latex: '\\rightarrow' },
        { symbol: '←', latex: '\\leftarrow' },
        { symbol: '↔', latex: '\\leftrightarrow' },
        { symbol: '⇒', latex: '\\Rightarrow' },
        { symbol: '⇐', latex: '\\Leftarrow' },
        { symbol: '⇔', latex: '\\Leftrightarrow' },
        { symbol: '↑', latex: '\\uparrow' },
        { symbol: '↓', latex: '\\downarrow' },
        { symbol: '↗', latex: '\\nearrow' },
        { symbol: '↘', latex: '\\searrow' }
      ]
    },
    functions: {
      name: t('Funksione', 'Functions'),
      symbols: [
        { symbol: 'sin', latex: '\\sin' },
        { symbol: 'cos', latex: '\\cos' },
        { symbol: 'tan', latex: '\\tan' },
        { symbol: 'log', latex: '\\log' },
        { symbol: 'ln', latex: '\\ln' },
        { symbol: 'exp', latex: '\\exp' },
        { symbol: 'lim', latex: '\\lim', template: true },
        { symbol: 'max', latex: '\\max' },
        { symbol: 'min', latex: '\\min' },
        { symbol: 'sup', latex: '\\sup' },
        { symbol: 'inf', latex: '\\inf' },
        { symbol: '∑', latex: '\\sum', template: true },
        { symbol: '∏', latex: '\\prod', template: true }
      ]
    }
  };

  const insertSymbol = (symbolData) => {
    const { latex, template } = symbolData;
    const textarea = textareaRef.current;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const text = mathInput;

    let newText;
    if (template) {
      newText = text.substring(0, start) + latex + text.substring(end);
      setMathInput(newText);

      setTimeout(() => {
        const newPosition = start + latex.indexOf('{}') + 1;
        textarea.setSelectionRange(newPosition, newPosition);
        textarea.focus();
      }, 0);
    } else {
      newText = text.substring(0, start) + latex + text.substring(end);
      setMathInput(newText);

      setTimeout(() => {
        const newPosition = start + latex.length;
        textarea.setSelectionRange(newPosition, newPosition);
        textarea.focus();
      }, 0);
    }
  };

  const handleInsert = () => {
    let finalInput = mathInput.trim();
    // Ensure it starts with $ and ends with $
    if (!finalInput.startsWith('$')) finalInput = '$' + finalInput;
    if (!finalInput.endsWith('$')) finalInput += '$';

    onInsert(finalInput);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <Dialog wide title={t('Simbole dhe formula', 'Symbols and formulas')} onClose={onClose}>
      <div className="math-editor">
        <div className="route-tabs">
          {Object.entries(symbolCategories).map(([key, category]) => (
            <button key={key} type="button" aria-pressed={activeTab === key} onClick={() => setActiveTab(key)}>{category.name}</button>
          ))}
        </div>
        <div className="symbol-grid">
          {symbolCategories[activeTab].symbols.map((symbolData, index) => (
            <button key={index} type="button" className="symbol-btn" onClick={() => insertSymbol(symbolData)} title={symbolData.latex}>{symbolData.symbol}</button>
          ))}
        </div>
        <div className="math-input-area">
          <label className="route-field">LaTeX<textarea ref={textareaRef} value={mathInput} onChange={(e) => setMathInput(e.target.value)} rows={4} className="math-textarea" /></label>
          <div><strong>{t('Pamja', 'Preview')}</strong>
            <div className="math-preview">{mathInput.replace(/\$/g, '').trim() ? <InlineMath math={mathInput.replace(/\$/g, '')} renderError={() => <span>{mathInput}</span>} /> : t('Formula shfaqet këtu.', 'The formula appears here.')}</div></div>
        </div>
        <div className="route-actions">
          <button type="button" className="route-button" onClick={handleInsert}>{t('Vendose në tekst', 'Insert')}</button>
          <button type="button" className="route-button route-button--line" onClick={onClose}>{t('Anulo', 'Cancel')}</button>
        </div>
      </div>
    </Dialog>
  );
};

export default MathEditor;
