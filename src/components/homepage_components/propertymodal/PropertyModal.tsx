import { useEffect } from "react";
import { FaBed, FaShower, FaSwimmingPool, FaCar } from "react-icons/fa";
import { IoMdClose } from "react-icons/io";
import { Button } from "../../ui/Button";
import OptimizedImage from "../../ui/OptimizedImage";
import { useFocusTrap } from "../../../hooks/useFocusTrap";
import { repairMojibake } from "../../../utils/textUtils";
import { useTranslation } from '@/hooks/useTranslation';
// Define the types for the property amenities
interface Amenity {
    amenities_type: string;
    amenities_count: number;
}
// Define the type for the property object
interface Property {
    id: number;
    property_name: string;
    property_description: string;
    property_location: string;
    property_img: string[];
    property_amenities: Amenity[];
}
// Define the props for the PropertyModal component
interface PropertyModalProps {
    property: Property | null; // Property can be null if not selected
    onClose: () => void; // onClose is a function that closes the modal
    handleNavigate: (property: Property) => void;
}

const PropertyModal: React.FC<PropertyModalProps> = ({ property, onClose, handleNavigate }) => {
  const { t } = useTranslation();
    const isOpen = property !== null;
    // TASK-4959: same accessible-dialog pattern as `ui/Modal.tsx` (focus trap + focus
    // return, WCAG 2.4.3 / 2.1.2).
    const dialogRef = useFocusTrap<HTMLDivElement>(isOpen);

    useEffect(() => {
        if (!isOpen) return;
        document.body.style.overflow = "hidden";
        const handleEsc = (e: KeyboardEvent) => {
            if (e.key === "Escape") onClose();
        };
        document.addEventListener("keydown", handleEsc);
        return () => {
            document.removeEventListener("keydown", handleEsc);
            document.body.style.overflow = "auto";
        };
    }, [isOpen, onClose]);

    if (!property) return null;

    // Function to render the correct icon based on the string identifier
    const renderIcon = (iconName: string) => {
        switch (iconName) {
            case 'bed':
                return <FaBed />;
            case 'shower':
                return <FaShower />;
            case 'pool':
                return <FaSwimmingPool />;
            case 'car':
                return <FaCar />;
            default:
                return null;
        }
    };

    return (
        <section
            className="fixed inset-0 flex items-center justify-center w-full bg-[color:color-mix(in_srgb,var(--text-primary)_70%,transparent)] z-[var(--z-modal)]"
            onClick={onClose}
            role="presentation"
        >
            <div
                ref={dialogRef}
                className="relative bg-bg-surface flex flex-col md:flex-row gap-5 rounded-lg shadow-level2 p-6 h-[70vh] md:h-[70vh] w-[80%] overflow-y-auto overflow-x-hidden text-text-primary"
                onClick={(e) => e.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-labelledby="property-modal-title"
            >
                {/* property image  */}
                <div className="flex-1 h-full min-h-[200px]">
                    <OptimizedImage
                        src={property.property_img[0] ?? ""}
                        alt={property.property_name}
                        className="w-full md:h-full object-cover rounded-lg"
                        wrapperClassName="h-full min-h-[200px]"
                        sizes="(max-width: 768px) 100vw, 40vw"
                    />
                </div>
                {/* property details  */}
                <div className="flex-1 flex flex-col gap-4">
                    {/* modal close button  */}
                    <button
                        type="button"
                        onClick={onClose}
                        aria-label={t('sweep.closePropertyPreview')}
                        className="fixed right-2 top-2 cursor-pointer z-[var(--z-dropdown)] text-2xl text-[var(--text-contrast)] h-11 w-11 min-h-[44px] min-w-[44px] bg-[color:color-mix(in_srgb,var(--text-primary)_40%,transparent)] hover:bg-[color:color-mix(in_srgb,var(--text-primary)_60%,transparent)] flex justify-center items-center rounded-full"
                    >
                        <IoMdClose />
                    </button>
                    {/* title  */}
                    <div className="flex justify-between items-start">
                        <h2 id="property-modal-title" className="text-xl font-bold ">{property.property_name}</h2>
                    </div>
                    <hr />
                    {/* description  */}
                    <div className="flex flex-col gap-4">
                        <p className="text-text-muted mb-4 text-justify text-sm md:text-base tracking-wide">{repairMojibake(property.property_description)} </p>
                        <hr />
                        <div className="flex flex-row gap-1 md:gap-3">
                            <h3 className="font-semibold">{t('footer.navLocation')} </h3>
                            <p className="text-text-muted">: {property.property_location}</p>
                        </div>
                        <hr />
                        {/* amenities  */}
                        <div className="flex flex-col  md:flex-row gap-3 items-start">
                            <h3 className="font-semibold ">Amenities:</h3>
                            <ul className="list-disc list-inside grid grid-cols-12 gap-4">
                                {property.property_amenities.map((amenity: { amenities_icon?: string; amenities_type?: string }, index: number) => (
                                    <div className="flex items-center gap-3" key={index}>
                                        <span className="text-sm md:text-base" key={index}>{renderIcon(amenity.amenities_icon ?? "")}</span>
                                        <span className="text-sm md:text-base">{amenity.amenities_type}</span>
                                    </div>
                                ))}
                            </ul>
                        </div>
                        {/* redirecting button (redirecting to the property  detail page ) */}
                        <Button onClick={() => handleNavigate(property)} className="mt-4">
                            {t('sweep.viewDetails')}
                        </Button>
                    </div>

                </div>
            </div>
        </section>
    );
};

export default PropertyModal;
