/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { generateCompositeImage } from './services/geminiService';
import { Product } from './types';
import Header from './components/Header';
import ImageUploader from './components/ImageUploader';
import ObjectCard from './components/ObjectCard';
import Spinner from './components/Spinner';
import DebugModal from './components/DebugModal';
import TouchGhost from './components/TouchGhost';
import ProductSelector from './components/ProductSelector';
import AddProductModal from './components/AddProductModal';

// Pre-load a transparent image to use for hiding the default drag ghost.
// This prevents a race condition on the first drag.
const transparentDragImage = new Image();
transparentDragImage.src = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

// Helper to convert a data URL string to a File object
const dataURLtoFile = (dataurl: string, filename: string): File => {
    const arr = dataurl.split(',');
    if (arr.length < 2) throw new Error("Invalid data URL");
    const mimeMatch = arr[0].match(/:(.*?);/);
    if (!mimeMatch || !mimeMatch[1]) throw new Error("Could not parse MIME type from data URL");

    const mime = mimeMatch[1];
    const bstr = atob(arr[1]);
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while(n--){
        u8arr[n] = bstr.charCodeAt(n);
    }
    return new File([u8arr], filename, {type:mime});
}

const loadingMessages = [
    "Analyzing your product...",
    "Surveying the scene...",
    "Describing placement location with AI...",
    "Crafting the perfect composition prompt...",
    "Generating photorealistic options...",
    "Assembling the final scene..."
];

const predefinedProducts: Product[] = [
  {
    id: 1,
    name: 'Modern Wicker Vase',
    imageUrl: '/assets/object.jpeg',
  },
  {
    id: 2,
    name: 'Blue Armchair',
    imageUrl: '/assets/chair.jpeg',
  },
  {
    id: 3,
    name: 'Brass Floor Lamp',
    imageUrl: '/assets/lamp.jpeg',
  },
  {
    id: 4,
    name: 'Potted Fiddle Leaf Fig',
    imageUrl: '/assets/plant.jpeg',
  },
];


const App: React.FC = () => {
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [productImageFile, setProductImageFile] = useState<File | null>(null);
  const [sceneImage, setSceneImage] = useState<File | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingMessageIndex, setLoadingMessageIndex] = useState(0);
  const [persistedOrbPosition, setPersistedOrbPosition] = useState<{x: number, y: number} | null>(null);
  const [debugImageUrl, setDebugImageUrl] = useState<string | null>(null);
  const [debugPrompt, setDebugPrompt] = useState<string | null>(null);
  const [isDebugModalOpen, setIsDebugModalOpen] = useState(false);
  const [isAddProductModalOpen, setIsAddProductModalOpen] = useState(false);

  // State for touch drag & drop
  const [isTouchDragging, setIsTouchDragging] = useState<boolean>(false);
  const [touchGhostPosition, setTouchGhostPosition] = useState<{x: number, y: number} | null>(null);
  const [isHoveringDropZone, setIsHoveringDropZone] = useState<boolean>(false);
  const [touchOrbPosition, setTouchOrbPosition] = useState<{x: number, y: number} | null>(null);
  const sceneImgRef = useRef<HTMLImageElement>(null);
  
  const sceneImageUrl = sceneImage ? URL.createObjectURL(sceneImage) : null;
  const productImageUrl = selectedProduct ? selectedProduct.imageUrl : null;

  const handleProductImageUpload = useCallback((file: File) => {
    // useEffect will handle cleaning up the previous blob URL
    setError(null);
    try {
        const imageUrl = URL.createObjectURL(file);
        const product: Product = {
            id: Date.now(),
            name: file.name,
            imageUrl: imageUrl,
        };
        setProductImageFile(file);
        setSelectedProduct(product);
    } catch(err) {
      const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
      setError(`Could not load the product image. Details: ${errorMessage}`);
      console.error(err);
    }
  }, []);

  const handlePredefinedProductSelect = useCallback(async (product: Product) => {
    setError(null);
    setIsLoading(true); // Use main loader to indicate fetching
    try {
        const response = await fetch(product.imageUrl);
        if (!response.ok) {
            throw new Error(`Failed to load product image: ${product.name}`);
        }
        const blob = await response.blob();
        
        const filename = product.imageUrl.substring(product.imageUrl.lastIndexOf('/') + 1) || product.name.replace(/\s/g, '_') + '.jpeg';
        
        const file = new File([blob], filename, { type: blob.type });

        const productWithBlobUrl: Product = {
            ...product,
            imageUrl: URL.createObjectURL(file),
        }

        setProductImageFile(file);
        setSelectedProduct(productWithBlobUrl);
    } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
        setError(`Could not load the selected product. Details: ${errorMessage}`);
        console.error(err);
    } finally {
        setIsLoading(false);
    }
  }, []);

  const handleCustomProductUpload = useCallback((file: File) => {
    handleProductImageUpload(file);
    setIsAddProductModalOpen(false);
  }, [handleProductImageUpload]);


  const handleProductDrop = useCallback(async (position: {x: number, y: number}, relativePosition: { xPercent: number; yPercent: number; }) => {
    if (!productImageFile || !sceneImage || !selectedProduct) {
      setError('An unexpected error occurred. Please try again.');
      return;
    }
    setPersistedOrbPosition(position);
    setIsLoading(true);
    setError(null);
    try {
      const { finalImageUrl, debugImageUrl, finalPrompt } = await generateCompositeImage(
        productImageFile, 
        selectedProduct.name,
        sceneImage,
        sceneImage.name,
        relativePosition
      );
      setDebugImageUrl(debugImageUrl);
      setDebugPrompt(finalPrompt);
      const newSceneFile = dataURLtoFile(finalImageUrl, `generated-scene-${Date.now()}.jpeg`);
      setSceneImage(newSceneFile);

    } catch (err)
 {
      const errorMessage = err instanceof Error ? err.message : 'An unknown error occurred.';
      setError(`Failed to generate the image. ${errorMessage}`);
      console.error(err);
    } finally {
      setIsLoading(false);
      setPersistedOrbPosition(null);
    }
  }, [productImageFile, sceneImage, selectedProduct]);


  const handleReset = useCallback(() => {
    // Let useEffect handle URL revocation
    setSelectedProduct(null);
    setProductImageFile(null);
    setSceneImage(null);
    setError(null);
    setIsLoading(false);
    setPersistedOrbPosition(null);
    setDebugImageUrl(null);
    setDebugPrompt(null);
  }, []);

  const handleChangeProduct = useCallback(() => {
    // Let useEffect handle URL revocation
    setSelectedProduct(null);
    setProductImageFile(null);
    setPersistedOrbPosition(null);
    setDebugImageUrl(null);
    setDebugPrompt(null);
  }, []);
  
  const handleChangeScene = useCallback(() => {
    setSceneImage(null);
    setPersistedOrbPosition(null);
    setDebugImageUrl(null);
    setDebugPrompt(null);
  }, []);

  useEffect(() => {
    // Clean up the scene's object URL when the component unmounts or the URL changes
    return () => {
        if (sceneImageUrl) URL.revokeObjectURL(sceneImageUrl);
    };
  }, [sceneImageUrl]);
  
  useEffect(() => {
    // Clean up the product's object URL when the component unmounts or the URL changes
    return () => {
        if (productImageUrl && productImageUrl.startsWith('blob:')) {
            URL.revokeObjectURL(productImageUrl);
        }
    };
  }, [productImageUrl]);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | undefined;
    if (isLoading) {
        setLoadingMessageIndex(0); // Reset on start
        interval = setInterval(() => {
            setLoadingMessageIndex(prevIndex => (prevIndex + 1) % loadingMessages.length);
        }, 3000);
    }
    return () => {
        if (interval) clearInterval(interval);
    };
  }, [isLoading]);

  const handleTouchStart = (e: React.TouchEvent) => {
    if (!selectedProduct) return;
    // Prevent page scroll
    e.preventDefault();
    setIsTouchDragging(true);
    const touch = e.touches[0];
    setTouchGhostPosition({ x: touch.clientX, y: touch.clientY });
  };

  useEffect(() => {
    const handleTouchMove = (e: TouchEvent) => {
      if (!isTouchDragging) return;
      const touch = e.touches[0];
      setTouchGhostPosition({ x: touch.clientX, y: touch.clientY });
      
      const elementUnderTouch = document.elementFromPoint(touch.clientX, touch.clientY);
      const dropZone = elementUnderTouch?.closest<HTMLDivElement>('[data-dropzone-id="scene-uploader"]');

      if (dropZone) {
          const rect = dropZone.getBoundingClientRect();
          setTouchOrbPosition({ x: touch.clientX - rect.left, y: touch.clientY - rect.top });
          setIsHoveringDropZone(true);
      } else {
          setIsHoveringDropZone(false);
          setTouchOrbPosition(null);
      }
    };

    const handleTouchEnd = (e: TouchEvent) => {
      if (!isTouchDragging) return;
      
      const touch = e.changedTouches[0];
      const elementUnderTouch = document.elementFromPoint(touch.clientX, touch.clientY);
      const dropZone = elementUnderTouch?.closest<HTMLDivElement>('[data-dropzone-id="scene-uploader"]');

      if (dropZone && sceneImgRef.current) {
          const img = sceneImgRef.current;
          const containerRect = dropZone.getBoundingClientRect();
          const { naturalWidth, naturalHeight } = img;
          const { width: containerWidth, height: containerHeight } = containerRect;

          const imageAspectRatio = naturalWidth / naturalHeight;
          const containerAspectRatio = containerWidth / containerHeight;

          let renderedWidth, renderedHeight;
          if (imageAspectRatio > containerAspectRatio) {
              renderedWidth = containerWidth;
              renderedHeight = containerWidth / imageAspectRatio;
          } else {
              renderedHeight = containerHeight;
              renderedWidth = containerHeight * imageAspectRatio;
          }
          
          const offsetX = (containerWidth - renderedWidth) / 2;
          const offsetY = (containerHeight - renderedHeight) / 2;

          const dropX = touch.clientX - containerRect.left;
          const dropY = touch.clientY - containerRect.top;

          const imageX = dropX - offsetX;
          const imageY = dropY - offsetY;
          
          if (!(imageX < 0 || imageX > renderedWidth || imageY < 0 || imageY > renderedHeight)) {
            const xPercent = (imageX / renderedWidth) * 100;
            const yPercent = (imageY / renderedHeight) * 100;
            
            handleProductDrop({ x: dropX, y: dropY }, { xPercent, yPercent });
          }
      }

      setIsTouchDragging(false);
      setTouchGhostPosition(null);
      setIsHoveringDropZone(false);
      setTouchOrbPosition(null);
    };

    if (isTouchDragging) {
      document.body.style.overflow = 'hidden'; // Prevent scrolling
      window.addEventListener('touchmove', handleTouchMove, { passive: false });
      window.addEventListener('touchend', handleTouchEnd, { passive: false });
    }

    return () => {
      document.body.style.overflow = 'auto';
      window.removeEventListener('touchmove', handleTouchMove);
      window.removeEventListener('touchend', handleTouchEnd);
    };
  }, [isTouchDragging, handleProductDrop]);

  const renderContent = () => {
    if (error) {
       return (
           <div className="text-center animate-fade-in bg-red-50 border border-red-200 p-8 rounded-lg max-w-2xl mx-auto">
            <h2 className="text-3xl font-extrabold mb-4 text-red-800">An Error Occurred</h2>
            <p className="text-lg text-red-700 mb-6">{error}</p>
            <button
                onClick={handleReset}
                className="bg-red-600 hover:bg-red-700 text-white font-bold py-3 px-8 rounded-lg text-lg transition-colors"
              >
                Try Again
            </button>
          </div>
        );
    }
    
    if (productImageFile && sceneImage) {
        return (
          <div className="w-full max-w-7xl mx-auto animate-fade-in">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-8 items-stretch">
              {/* Product Column */}
              <div className="md:col-span-1 flex flex-col">
                <h2 className="text-2xl font-extrabold text-center mb-5 text-zinc-800">Product</h2>
                <div className="flex-grow flex items-center justify-center">
                  <div 
                      draggable="true" 
                      onDragStart={(e) => {
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setDragImage(transparentDragImage, 0, 0);
                      }}
                      onTouchStart={handleTouchStart}
                      className="cursor-move w-full max-w-xs"
                  >
                      <ObjectCard product={selectedProduct!} isSelected={true} />
                  </div>
                </div>
                <div className="text-center mt-4">
                   <div className="h-5 flex items-center justify-center">
                    <button
                        onClick={handleChangeProduct}
                        className="text-sm text-blue-600 hover:text-blue-800 font-semibold"
                    >
                        Change Product
                    </button>
                   </div>
                </div>
              </div>
              {/* Scene Column */}
              <div className="md:col-span-2 flex flex-col">
                <h2 className="text-2xl font-extrabold text-center mb-5 text-zinc-800">Scene</h2>
                <div className="flex-grow flex items-center justify-center">
                  <ImageUploader 
                      ref={sceneImgRef}
                      id="scene-uploader" 
                      onFileSelect={setSceneImage} 
                      imageUrl={sceneImageUrl}
                      isDropZone={!!sceneImage && !isLoading}
                      onProductDrop={handleProductDrop}
                      persistedOrbPosition={persistedOrbPosition}
                      showDebugButton={!!debugImageUrl && !isLoading}
                      onDebugClick={() => setIsDebugModalOpen(true)}
                      isTouchHovering={isHoveringDropZone}
                      touchOrbPosition={touchOrbPosition}
                  />
                </div>
                <div className="text-center mt-4">
                  <div className="h-5 flex items-center justify-center">
                    {sceneImage && !isLoading && (
                      <button
                          onClick={handleChangeScene}
                          className="text-sm text-blue-600 hover:text-blue-800 font-semibold"
                      >
                          Change Scene
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
            <div className="text-center mt-10 min-h-[8rem] flex flex-col justify-center items-center">
               {isLoading ? (
                 <div className="animate-fade-in">
                    <Spinner />
                    <p className="text-xl mt-4 text-zinc-600 transition-opacity duration-500">{loadingMessages[loadingMessageIndex]}</p>
                 </div>
               ) : (
                 <p className="text-zinc-500 animate-fade-in">
                    Drag the product onto a location in the scene, or simply click where you want it.
                 </p>
               )}
            </div>
          </div>
        );
    }
    
    // Initial setup view
    return (
      <div className="w-full max-w-6xl mx-auto animate-fade-in space-y-12">
        {/* Product Selection Step */}
        <div className="flex flex-col">
          <div className="flex items-center gap-4 mb-5">
              <div className="flex-shrink-0 bg-blue-600 text-white rounded-full h-10 w-10 flex items-center justify-center text-xl font-bold">1</div>
              <h2 className="text-3xl font-extrabold text-zinc-800">Choose a Product</h2>
          </div>
          {isLoading && !selectedProduct ? (
            <div className="flex justify-center items-center h-64">
                <Spinner />
            </div>
          ) : selectedProduct ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
              <div className="max-w-xs mx-auto">
                <ObjectCard product={selectedProduct} isSelected={true} />
              </div>
              <div className="text-center md:text-left">
                <p className="text-lg text-zinc-600 mb-4">Product selected! Now just upload a scene to continue.</p>
                <button
                    onClick={handleChangeProduct}
                    className="bg-zinc-100 hover:bg-zinc-200 text-zinc-800 font-bold py-2 px-6 rounded-lg text-md transition-colors border border-zinc-300 shadow-sm"
                >
                    Change Product
                </button>
              </div>
            </div>
          ) : (
            <ProductSelector
              products={predefinedProducts}
              onSelect={handlePredefinedProductSelect}
              onAddOwnProductClick={() => setIsAddProductModalOpen(true)}
            />
          )}
        </div>

        {/* Separator */}
        <hr className="border-t border-zinc-200" />
        
        {/* Scene Upload Step */}
        <div className={`flex flex-col transition-opacity duration-500 ${!selectedProduct ? 'opacity-50' : 'opacity-100'}`}>
          <div className="flex items-center gap-4 mb-5">
              <div className={`flex-shrink-0 rounded-full h-10 w-10 flex items-center justify-center text-xl font-bold ${!selectedProduct ? 'bg-zinc-300 text-zinc-600' : 'bg-blue-600 text-white'}`}>2</div>
              <h2 className="text-3xl font-extrabold text-zinc-800">Upload a Scene</h2>
          </div>
          <div className={!selectedProduct ? 'pointer-events-none' : ''}>
            <ImageUploader 
              id="scene-uploader"
              onFileSelect={setSceneImage}
              imageUrl={sceneImageUrl}
            />
          </div>
          {!selectedProduct && (
            <p className="text-center text-zinc-500 mt-4">Please select a product first.</p>
          )}
        </div>

        <AddProductModal
            isOpen={isAddProductModalOpen}
            onClose={() => setIsAddProductModalOpen(false)}
            onFileSelect={handleCustomProductUpload}
        />
      </div>
    );
  };
  
  return (
    <div className="min-h-screen bg-white text-zinc-800 flex items-center justify-center p-4 md:p-8">
      <TouchGhost 
        imageUrl={isTouchDragging ? productImageUrl : null} 
        position={touchGhostPosition}
      />
      <div className="flex flex-col items-center gap-8 w-full">
        <Header />
        <main className="w-full">
          {renderContent()}
        </main>
      </div>
      <DebugModal 
        isOpen={isDebugModalOpen} 
        onClose={() => setIsDebugModalOpen(false)}
        imageUrl={debugImageUrl}
        prompt={debugPrompt}
      />
    </div>
  );
};

export default App;
