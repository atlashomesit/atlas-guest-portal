import React from 'react';
import { Link } from 'react-router-dom';
import { getTenantContext } from '../../tenant/tenantContext';
import { getTenantOverrides, shouldHideAtlasBranding } from '../../tenant/tenantOverrides';
import '../homepage_components/atlas-home-v2.css';
import { useTranslation } from '@/hooks/useTranslation';

type AtlasNeighbourhoodRibbonProps = {
  /** "ribbon" (default) is the full strip between hero and grid; "closer" is the calm one-liner under the grid. */
  variant?: 'ribbon' | 'closer';
  /** GUEST-072: how many homes are live. The closer line makes a claim about "the homes", so it is not shown for a single home, and it never prints a fixed number. */
  homeCount?: number;
};

/**
 * A thin location strip that bridges the hero and the "Our Homes" grid, giving
 * the first scroll a heartbeat: hero → place → homes. The KPHB copy is
 * Atlas-specific, so the strip is hidden on white-label tenant subdomains
 * (RA-006) where neighbourhood data isn't yet wired through.
 */
const AtlasNeighbourhoodRibbon: React.FC<AtlasNeighbourhoodRibbonProps> = ({ variant = 'ribbon', homeCount }) => {
  const { t } = useTranslation();
  const tenant = getTenantContext();
  // KPHB copy applies to Atlas surfaces (marketplace root + the `atlas` tenant)
  // only — hidden on white-label tenants, matching the rest of the page (RA-006).
  const showAtlasContent = !shouldHideAtlasBranding(tenant, getTenantOverrides(tenant?.slug));
  const ref = React.useRef<HTMLElement>(null);
  const [visible, setVisible] = React.useState(false);

  React.useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => entries.forEach((entry) => entry.isIntersecting && setVisible(true)),
      { threshold: 0.3 },
    );
    io.observe(node);
    return () => io.disconnect();
  }, []);

  if (!showAtlasContent) return null;

  if (variant === 'closer') {
    if (typeof homeCount === 'number' && homeCount < 2) return null;
    return (
      <section className="ahv2-ribbon ahv2-ribbon--closer" aria-label={t('sweep.neighbourhoodNote')}>
        <span className="ahv2-ribbon-left">
          <span className="ahv2-dot" aria-hidden="true" />
          {t('sweep.theHomesAreAllWithinA')}
        </span>
      </section>
    );
  }

  return (
    <section
      ref={ref}
      className={`ahv2-ribbon${visible ? ' ahv2-in' : ''}`}
      aria-label={t('sweep.neighbourhoodQuickFacts')}
    >
      <span className="ahv2-ribbon-left">
        <span className="ahv2-dot" aria-hidden="true" />
        {t('sweep.neighbourhood')}
      </span>
      <div className="ahv2-ribbon-middle">
        <span className="ahv2-ribbon-stat">{t('sweep.minToMetro')}</span>
        <span className="ahv2-ribbon-stat">{t('sweep.minToHitecCity')}</span>
        <span className="ahv2-ribbon-stat">{t('sweep.ownerOnCall')}</span>
      </div>
      <Link className="ahv2-ribbon-right" to="/location">
        {t('sweep.seeTheNeighbourhood')}
        <span className="ahv2-arrow" aria-hidden="true">→</span>
      </Link>
    </section>
  );
};

export default AtlasNeighbourhoodRibbon;
