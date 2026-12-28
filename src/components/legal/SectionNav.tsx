import { useEffect, useId, useState, type MouseEvent } from "react";
import { useTranslation } from '@/hooks/useTranslation';

interface SectionNavProps {
  sections: { id: string; label: string }[];
  collapsibleOnMobile?: boolean;
  toggleLabel?: string;
  nativeDisclosure?: boolean;
}

const SectionNav = ({ sections, collapsibleOnMobile = false, toggleLabel = "Jump to a topic", nativeDisclosure = false }: SectionNavProps) => {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const [desktop, setDesktop] = useState(() => typeof window !== "undefined" && window.matchMedia("(min-width: 1024px)").matches);
  useEffect(() => {
    if (!nativeDisclosure) return;
    const media = window.matchMedia("(min-width: 1024px)");
    const update = () => { setDesktop(media.matches); setExpanded(false); };
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, [nativeDisclosure]);
  const listId = useId();
  const goToTopic = (event: MouseEvent<HTMLAnchorElement>, id: string) => {
    if (!collapsibleOnMobile || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const target = document.getElementById(id);
    if (!target) return;
    event.preventDefault();
    setExpanded(false);
    window.location.hash = id;
    requestAnimationFrame(() => {
      target.tabIndex = -1;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: "start" });
    });
  };
  if (!sections.length) return null;

  if (nativeDisclosure) return (
    <nav aria-label={t('sweep.sectionNavigation')} className="privacy-topics sticky top-24 bg-bg-surface border border-border-subtle rounded-xl shadow-sm h-fit z-[var(--z-sticky)]">
      <details open={desktop || expanded} onToggle={event => { if (!desktop) setExpanded(event.currentTarget.open); }}>
        <summary>{toggleLabel}</summary>
        <ul className="space-y-2 text-sm">
          {sections.map(section => <li key={section.id}><a href={`#${section.id}`} onClick={event => goToTopic(event, section.id)} className="text-text-muted hover:text-[var(--accent-text)] font-medium">{section.label}</a></li>)}
        </ul>
      </details>
    </nav>
  );

  return (
    <nav
      aria-label={t('sweep.sectionNavigation')}
      className={`sticky top-24 bg-bg-surface border border-border-subtle rounded-xl p-4 shadow-sm h-fit z-[var(--z-sticky)] ${collapsibleOnMobile ? "section-nav--collapsible" : ""} ${expanded ? "section-nav--expanded" : ""}`}
    >
      <p className="section-nav-label text-sm font-semibold text-text-primary mb-3">{collapsibleOnMobile ? toggleLabel : "Jump to section"}</p>
      {collapsibleOnMobile && (
        <button
          type="button"
          className="section-nav-toggle"
          aria-expanded={expanded}
          aria-controls={listId}
          onClick={() => setExpanded(value => !value)}
        >
          <span>{toggleLabel}</span>
          <svg
            className={`h-5 w-5 shrink-0 text-text-muted transition-transform ${expanded ? "rotate-180" : ""}`}
            viewBox="0 0 20 20"
            fill="currentColor"
            aria-hidden="true"
          >
            <path
              fillRule="evenodd"
              d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
              clipRule="evenodd"
            />
          </svg>
        </button>
      )}
      <ul id={listId} className="space-y-2 text-sm">
        {sections.map((section) => (
          <li key={section.id}>
            <a
              href={`#${section.id}`}
              onClick={(event) => goToTopic(event, section.id)}
              className="text-text-muted hover:text-[var(--accent-text)] font-medium"
            >
              {section.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
};

export default SectionNav;
