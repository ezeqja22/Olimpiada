import React, { useState, useRef } from 'react';
import { useLanguage } from '../context/LanguageContext';
import './ImageUpload.css';

const ImageUpload = ({ onImagesChange, maxImages = 5, disabled = false, resetTrigger, previews = true, images: controlledImages }) => {
    const [internalImages, setInternalImages] = useState([]);
    const { lang } = useLanguage(), sq = lang === 'sq';
    const fileInputRef = useRef(null);

    // Use controlled images if provided, otherwise use internal state
    const currentImages = controlledImages || internalImages;

    // Allow parent to reset the internal state (after successful submit)
    React.useEffect(() => {
        if (!controlledImages) {
            setInternalImages([]);
        }
        // We don't call onImagesChange([]) here to avoid loops if parent triggers reset
        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    }, [resetTrigger, controlledImages]);

    const handleFileSelect = (event) => {
        const files = Array.from(event.target.files);
        // Use currentImages instead of just internal state
        const newImagesList = [...currentImages];

        // Filter valid image files
        const validFiles = files.filter(file => {
            const isValidType = file.type.startsWith('image/');
            const isValidSize = file.size <= 5 * 1024 * 1024; // 5MB limit
            return isValidType && isValidSize;
        });

        // Add new images if under limit
        const remainingSlots = maxImages - currentImages.length;
        const filesToAdd = validFiles.slice(0, remainingSlots);

        filesToAdd.forEach(file => {
            const reader = new FileReader();
            reader.onload = (e) => {
                const newImage = {
                    id: Date.now() + Math.random(),
                    file: file,
                    preview: e.target.result,
                    name: file.name
                };
                newImagesList.push(newImage);

                // Update internal state only if uncontrolled
                if (!controlledImages) {
                    setInternalImages([...newImagesList]);
                }
                onImagesChange(newImagesList);
            };
            reader.readAsDataURL(file);
        });

        // Reset file input
        event.target.value = '';
    };

    const removeImage = (imageId) => {
        const newImagesList = currentImages.filter(img => img.id !== imageId);

        // Update internal state only if uncontrolled
        if (!controlledImages) {
            setInternalImages(newImagesList);
        }
        onImagesChange(newImagesList);
    };

    return <div className="image-upload">
        {previews && currentImages.length > 0 && <ul>{currentImages.map((image, index) => <li key={image.id}>
            <img src={image.preview} alt={image.name} />
            <button type="button" onClick={() => removeImage(image.id)} aria-label={`${sq ? 'Hiq figurën' : 'Remove figure'} ${index + 1}`}>{sq ? 'Hiq' : 'Remove'}</button>
        </li>)}</ul>}
        <button type="button" className="route-text-button" onClick={() => fileInputRef.current?.click()} disabled={disabled || currentImages.length >= maxImages}>{sq ? 'Shto figura' : 'Add figures'}</button>
        <input ref={fileInputRef} type="file" accept="image/*" multiple onChange={handleFileSelect} hidden disabled={disabled} />
    </div>;
};

export default ImageUpload;
