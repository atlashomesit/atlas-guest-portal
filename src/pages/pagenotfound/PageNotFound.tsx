import SEO from "../../components/SEO";
import StateMessage from "../../components/StateMessage";
import { getTenantBrandName } from "../../tenant/displayBrand";
import { useTranslation } from '@/hooks/useTranslation';

const PageNotFound = () => {
  const { t } = useTranslation();
  const brandName = getTenantBrandName();
  return (
    <>
      <SEO
        title={t('sweep.pageNotFound3', { brandName })}
        description={`The page you requested is not available on ${brandName}. Return to the homepage to browse stays.`}
      />
      <StateMessage
        data-testid="page-not-found"
        icon="🧭"
        title={t('sweep.weCouldnTFindThatPage')}
        message={`The page you’re looking for doesn’t exist or has moved. Let’s get you back to browsing homes on ${brandName}.`}
        primaryAction={{ label: t('selfCheckIn.backToHomepage'), to: "/" }}
      />
    </>
  );
};

export default PageNotFound;
