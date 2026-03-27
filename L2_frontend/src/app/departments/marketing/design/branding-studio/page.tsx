'use client'

/**
 * Branding Studio Page
 * Create custom posters, banners, and marketing materials with brand assets
 * Using Fabric.js for canvas manipulation
 */

import React, { useState, useRef, useCallback, useEffect } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { 
  Sparkles, 
  Save, 
  Download, 
  Upload, 
  Type, 
  Wand2,
  Trash2
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useSidebar } from '@/contexts/SidebarContext'
import { Canvas, IText, Image as FabricImage, Object as FabricObject } from 'fabric'
import { useTranslation } from 'react-i18next'

interface BrandAsset {
  id: string
  name: string
  file: string
  type: 'logo' | 'background' | 'image'
}

// Available brands
const BRANDS = [
  '24Indoor',
  'Beestenboel',
  'Bungelland',
  'Candy Castle',
  'Monkey Town',
  'Rascals',
  'Street Jump',
  'Tobebox',
]

// Mock brand colors (simplified)
const BRAND_COLORS: Record<string, string[]> = {
  '24Indoor': ['#1E3A5F', '#FFFFFF', '#000000'],
  'Beestenboel': ['#E88E24', '#183A1B', '#0F6D37'],
  'Monkey Town': ['#1a4621', '#277833', '#3b953e'],
}

// Mock brand fonts
const BRAND_FONTS: Record<string, string[]> = {
  '24Indoor': ['Roboto', 'Roboto Bold', 'Roboto Light'],
  'Beestenboel': ['Obelix Pro', 'Roboto'],
  'Monkey Town': ['Raleway', 'Raleway Bold'],
}

// Canvas dimension presets
interface DimensionPreset {
  id: string
  name: string
  width: number
  height: number
  description: string
}

const DIMENSION_PRESETS: DimensionPreset[] = [
  { id: 'instagram-story', name: 'Instagram Story', width: 1080, height: 1920, description: '9:16' },
  { id: 'instagram-post', name: 'Instagram Post', width: 1080, height: 1080, description: '1:1' },
  { id: 'instagram-reel', name: 'Instagram Reel', width: 1080, height: 1920, description: '9:16' },
  { id: 'facebook-post', name: 'Facebook Post', width: 1200, height: 630, description: '1.91:1' },
  { id: 'facebook-cover', name: 'Facebook Cover', width: 1640, height: 859, description: '1.91:1' },
  { id: 'twitter-post', name: 'Twitter Post', width: 1200, height: 675, description: '16:9' },
  { id: 'linkedin-post', name: 'LinkedIn Post', width: 1200, height: 627, description: '1.91:1' },
  { id: 'youtube-thumbnail', name: 'YouTube Thumbnail', width: 1280, height: 720, description: '16:9' },
  { id: 'a4-portrait', name: 'A4 Portrait', width: 2480, height: 3508, description: 'Portrait' },
  { id: 'a4-landscape', name: 'A4 Landscape', width: 3508, height: 2480, description: 'Landscape' },
  { id: 'a3-portrait', name: 'A3 Portrait', width: 3508, height: 4961, description: 'Portrait' },
  { id: 'a3-landscape', name: 'A3 Landscape', width: 4961, height: 3508, description: 'Landscape' },
  { id: 'custom', name: 'Custom', width: 1920, height: 1080, description: 'Custom dimensions' },
]

// Mock assets
const mockLogos: BrandAsset[] = [
  { id: '1', name: '24Indoor Logo Dark', file: '/brands/24indoor/logos/24INDOOR LOGO 1.png', type: 'logo' },
  { id: '2', name: '24Indoor Logo White', file: '/brands/24indoor/logos/24INDOOR LOGO WIT.png', type: 'logo' },
]

const mockBackgrounds: BrandAsset[] = [
  { id: 'bg1', name: 'White Background', file: '', type: 'background' },
  { id: 'bg2', name: 'Black Background', file: '', type: 'background' },
  { id: 'bg3', name: 'Gradient Background', file: '/brands/24indoor/logos/24INDOOR LOGO 1.png', type: 'background' },
]

const mockImages: BrandAsset[] = [
  { id: 'img1', name: 'Sample Image 1', file: '/brands/24indoor/logos/24INDOOR LOGO 1.png', type: 'image' },
  { id: 'img2', name: 'Sample Image 2', file: '/brands/24indoor/logos/24INDOOR LOGO WIT.png', type: 'image' },
]

export default function BrandingStudioPage() {
  const { t } = useTranslation()
  const { isOpen: sidebarOpen } = useSidebar()
  const [selectedBrand, setSelectedBrand] = useState<string>('24Indoor')
  const [canvasDimensions, setCanvasDimensions] = useState({ width: 1920, height: 1080 })
  const [selectedPreset, setSelectedPreset] = useState<string>('custom')
  const [canvasBackground, setCanvasBackground] = useState<{ type: 'color' | 'image'; value: string }>({
    type: 'color',
    value: '#FFFFFF',
  })
  const [selectedObject, setSelectedObject] = useState<FabricObject | null>(null)
  const [canvasScale, setCanvasScale] = useState(1)
  
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const fabricCanvasRef = useRef<Canvas | null>(null)
  const canvasContainerRef = useRef<HTMLDivElement>(null)

  // Get brand-specific assets
  const brandLogos = mockLogos.filter((logo) => logo.name.includes(selectedBrand) || selectedBrand === '24Indoor')
  const brandBackgrounds = mockBackgrounds
  const brandImages = mockImages
  const brandColors = BRAND_COLORS[selectedBrand] || BRAND_COLORS['24Indoor']
  const brandFonts = BRAND_FONTS[selectedBrand] || BRAND_FONTS['24Indoor']

  // Initialize Fabric canvas
  useEffect(() => {
    if (!canvasRef.current) return

    const canvas = new Canvas(canvasRef.current, {
      width: canvasDimensions.width,
      height: canvasDimensions.height,
      backgroundColor: canvasBackground.type === 'color' ? canvasBackground.value : undefined,
    })

    fabricCanvasRef.current = canvas

    // Handle object selection
    canvas.on('selection:created', (e: { selected?: FabricObject[] }) => {
      setSelectedObject(e.selected?.[0] || null)
    })

    canvas.on('selection:updated', (e: { selected?: FabricObject[] }) => {
      setSelectedObject(e.selected?.[0] || null)
    })

    canvas.on('selection:cleared', () => {
      setSelectedObject(null)
    })

    // Handle object modification
    canvas.on('object:modified', () => {
      canvas.renderAll()
    })

    // Set background image if needed
    if (canvasBackground.type === 'image' && canvasBackground.value) {
      FabricImage.fromURL(canvasBackground.value).then((img: FabricImage) => {
        img.scaleToWidth(canvas.width!)
        img.scaleToHeight(canvas.height!)
        canvas.backgroundImage = img
        canvas.renderAll()
      })
    }

    return () => {
      canvas.dispose()
    }
  }, [canvasDimensions.width, canvasDimensions.height, canvasBackground])

  // Update canvas size when dimensions change
  useEffect(() => {
    if (!fabricCanvasRef.current) return
    const canvas = fabricCanvasRef.current
    canvas.setDimensions({
      width: canvasDimensions.width,
      height: canvasDimensions.height,
    })
    canvas.backgroundColor = canvasBackground.type === 'color' ? canvasBackground.value : 'transparent'
    canvas.renderAll()
  }, [canvasDimensions, canvasBackground])

  // Calculate canvas scale
  useEffect(() => {
    const updateScale = () => {
      if (!canvasContainerRef.current) return
      
      const container = canvasContainerRef.current
      const containerWidth = container.clientWidth - 64
      const containerHeight = container.clientHeight - 64
      
      const aspectRatio = canvasDimensions.width / canvasDimensions.height
      const containerAspectRatio = containerWidth / containerHeight
      
      let scale: number
      if (aspectRatio > containerAspectRatio) {
        scale = containerWidth / canvasDimensions.width
      } else {
        scale = containerHeight / canvasDimensions.height
      }
      
      setCanvasScale(Math.min(scale, 1))
    }
    
    updateScale()
    window.addEventListener('resize', updateScale)
    return () => window.removeEventListener('resize', updateScale)
  }, [canvasDimensions, sidebarOpen])

  // Handle dimension preset change
  const handlePresetChange = (presetId: string) => {
    setSelectedPreset(presetId)
    if (presetId !== 'custom') {
      const preset = DIMENSION_PRESETS.find((p) => p.id === presetId)
      if (preset) {
        setCanvasDimensions({ width: preset.width, height: preset.height })
      }
    }
  }

  // Handle custom dimension change
  const handleCustomDimensionChange = (field: 'width' | 'height', value: number) => {
    setCanvasDimensions((prev) => ({ ...prev, [field]: value }))
    if (selectedPreset !== 'custom') {
      setSelectedPreset('custom')
    }
  }

  // Add text
  const addText = () => {
    if (!fabricCanvasRef.current) return
    
    const text = new IText('New Text', {
      left: 100,
      top: 100,
      fontSize: 24,
      fontFamily: brandFonts[0] || 'Roboto',
      fill: brandColors[0] || '#000000',
    })
    
    fabricCanvasRef.current.add(text)
    fabricCanvasRef.current.setActiveObject(text)
    fabricCanvasRef.current.renderAll()
  }

  // Add image
  const addImage = (imageAsset: BrandAsset) => {
    if (!fabricCanvasRef.current) return
    
    FabricImage.fromURL(imageAsset.file).then((img: FabricImage) => {
      img.set({
        left: 100,
        top: 100,
        scaleX: 0.5,
        scaleY: 0.5,
      })
      fabricCanvasRef.current!.add(img)
      fabricCanvasRef.current!.setActiveObject(img)
      fabricCanvasRef.current!.renderAll()
    })
  }

  // Add logo
  const addLogo = (logoAsset: BrandAsset) => {
    if (!fabricCanvasRef.current) return
    
    FabricImage.fromURL(logoAsset.file).then((img: FabricImage) => {
      img.set({
        left: 100,
        top: 100,
        scaleX: 0.3,
        scaleY: 0.3,
      })
      fabricCanvasRef.current!.add(img)
      fabricCanvasRef.current!.setActiveObject(img)
      fabricCanvasRef.current!.renderAll()
    })
  }

  // Delete selected object
  const deleteSelected = () => {
    if (!fabricCanvasRef.current || !selectedObject) return
    fabricCanvasRef.current.remove(selectedObject)
    fabricCanvasRef.current.renderAll()
    setSelectedObject(null)
  }

  // Set background
  const setBackground = (type: 'color' | 'image', value: string) => {
    setCanvasBackground({ type, value })
  }

  // Update selected object properties
  const updateSelectedObject = (updates: Record<string, any>) => {
    if (!fabricCanvasRef.current || !selectedObject) return
    selectedObject.set(updates)
    fabricCanvasRef.current.renderAll()
    setSelectedObject(selectedObject)
  }

  // AI improvement (placeholder)
  const handleAIImprovement = () => {
    alert('AI improvement feature will be available when backend is connected.')
  }

  // Save design
  const handleSave = () => {
    if (!fabricCanvasRef.current) return
    const json = JSON.stringify(fabricCanvasRef.current.toJSON())
    console.log('Saving design:', json)
    alert('Design saved! (Backend integration pending)')
  }

  // Export design
  const handleExport = () => {
    if (!fabricCanvasRef.current) return
    const dataURL = fabricCanvasRef.current.toDataURL({ 
      format: 'png', 
      quality: 1,
      multiplier: 1 
    })
    const link = document.createElement('a')
    link.download = 'design.png'
    link.href = dataURL
    link.click()
  }

  // Get aspect ratio display
  const getAspectRatio = () => {
    const ratio = canvasDimensions.width / canvasDimensions.height
    if (Math.abs(ratio - 16/9) < 0.01) return '16:9'
    if (Math.abs(ratio - 9/16) < 0.01) return '9:16'
    if (Math.abs(ratio - 1) < 0.01) return '1:1'
    if (Math.abs(ratio - 4/3) < 0.01) return '4:3'
    if (Math.abs(ratio - 3/4) < 0.01) return '3:4'
    if (Math.abs(ratio - 21/9) < 0.01) return '21:9'
    const gcd = (a: number, b: number): number => b === 0 ? a : gcd(b, a % b)
    const divisor = gcd(canvasDimensions.width, canvasDimensions.height)
    return `${canvasDimensions.width / divisor}:${canvasDimensions.height / divisor}`
  }

  return (
    <div className="space-y-6 h-[calc(100vh-8rem)] flex flex-col">
      {/* Page header */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <Sparkles className="h-6 w-6 text-primary" />
            <h1 className="text-3xl font-bold text-foreground">
              {t('pages.brandingStudio.title', { defaultValue: 'Branding Studio' })}
            </h1>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" onClick={handleAIImprovement} className="gap-2">
              <Wand2 className="h-4 w-4" />
              AI Improve
            </Button>
            <Button variant="outline" onClick={handleExport} className="gap-2">
              <Download className="h-4 w-4" />
              Export
            </Button>
            <Button onClick={handleSave} className="gap-2">
              <Save className="h-4 w-4" />
              Save
            </Button>
          </div>
        </div>
        <p className="text-muted-foreground">
          Create custom posters, banners, and marketing materials with brand assets
        </p>
      </div>

      <div className="flex-1 flex gap-4 overflow-hidden">
        {/* Left sidebar - Tools and Assets */}
        <div className={cn(
          "flex-shrink-0 flex flex-col gap-4 overflow-y-auto border-r border-border transition-all duration-300",
          sidebarOpen ? "w-64 pr-4" : "w-0 pr-0 border-r-0 overflow-hidden"
        )}>
          {/* Brand Selection */}
          <Card className="border-2">
            <CardHeader className="pb-3 border-b">
              <CardTitle className="text-sm font-semibold">Brand</CardTitle>
            </CardHeader>
            <CardContent className="pt-3">
              <Select value={selectedBrand} onValueChange={setSelectedBrand}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {BRANDS.map((brand) => (
                    <SelectItem key={brand} value={brand}>
                      {brand}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </CardContent>
          </Card>

          {/* Canvas Dimensions */}
          <Card className="border-2">
            <CardHeader className="pb-3 border-b">
              <CardTitle className="text-sm font-semibold">Canvas Size</CardTitle>
            </CardHeader>
            <CardContent className="pt-3 space-y-3">
              <div className="space-y-2">
                <Label>Preset Dimensions</Label>
                <Select value={selectedPreset} onValueChange={handlePresetChange}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DIMENSION_PRESETS.map((preset) => (
                      <SelectItem key={preset.id} value={preset.id}>
                        {preset.name} ({preset.description})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Custom Dimensions</Label>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Width (px)</Label>
                    <Input
                      type="number"
                      value={canvasDimensions.width}
                      onChange={(e) => handleCustomDimensionChange('width', parseInt(e.target.value) || 1920)}
                      min={100}
                      max={10000}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs text-muted-foreground">Height (px)</Label>
                    <Input
                      type="number"
                      value={canvasDimensions.height}
                      onChange={(e) => handleCustomDimensionChange('height', parseInt(e.target.value) || 1080)}
                      min={100}
                      max={10000}
                    />
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">
                  Aspect Ratio: {getAspectRatio()}
                </p>
              </div>
            </CardContent>
          </Card>

          {/* Background Selection */}
          <Card className="border-2">
            <CardHeader className="pb-3 border-b">
              <CardTitle className="text-sm font-semibold">Background</CardTitle>
            </CardHeader>
            <CardContent className="pt-3 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant={canvasBackground.type === 'color' && canvasBackground.value === '#FFFFFF' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setBackground('color', '#FFFFFF')}
                  className="h-12 border-2"
                >
                  White
                </Button>
                <Button
                  variant={canvasBackground.type === 'color' && canvasBackground.value === '#000000' ? 'default' : 'outline'}
                  size="sm"
                  onClick={() => setBackground('color', '#000000')}
                  className="h-12 border-2"
                >
                  Black
                </Button>
              </div>
              <div className="text-xs text-muted-foreground mb-2">Uploaded Backgrounds:</div>
              <div className="space-y-2">
                {brandBackgrounds.map((bg) => (
                  <Button
                    key={bg.id}
                    variant={canvasBackground.type === 'image' && canvasBackground.value === bg.file ? 'default' : 'outline'}
                    size="sm"
                    onClick={() => bg.file && setBackground('image', bg.file)}
                    className="w-full justify-start text-xs border"
                    disabled={!bg.file}
                  >
                    {bg.name}
                  </Button>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Add Elements */}
          <Card className="border-2">
            <CardHeader className="pb-3 border-b">
              <CardTitle className="text-sm font-semibold">Add Elements</CardTitle>
            </CardHeader>
            <CardContent className="pt-3 space-y-2">
              <Button onClick={addText} variant="outline" className="w-full justify-start gap-2 border-2">
                <Type className="h-4 w-4" />
                Add Text
              </Button>
              <Button variant="outline" className="w-full justify-start gap-2 border-2" disabled>
                <Upload className="h-4 w-4" />
                Upload Image
              </Button>
            </CardContent>
          </Card>

          {/* Brand Logos */}
          <Card className="border-2">
            <CardHeader className="pb-3 border-b">
              <CardTitle className="text-sm font-semibold">Logos</CardTitle>
            </CardHeader>
            <CardContent className="pt-3 space-y-2">
              {brandLogos.map((logo) => (
                <Button
                  key={logo.id}
                  variant="outline"
                  size="sm"
                  onClick={() => addLogo(logo)}
                  className="w-full justify-start text-xs border"
                >
                  {logo.name}
                </Button>
              ))}
            </CardContent>
          </Card>

          {/* Brand Images */}
          <Card className="border-2">
            <CardHeader className="pb-3 border-b">
              <CardTitle className="text-sm font-semibold">Images</CardTitle>
            </CardHeader>
            <CardContent className="pt-3 space-y-2">
              {brandImages.map((img) => (
                <Button
                  key={img.id}
                  variant="outline"
                  size="sm"
                  onClick={() => addImage(img)}
                  className="w-full justify-start text-xs border"
                >
                  {img.name}
                </Button>
              ))}
            </CardContent>
          </Card>

          {/* Brand Colors */}
          <Card className="border-2">
            <CardHeader className="pb-3 border-b">
              <CardTitle className="text-sm font-semibold">Brand Colors</CardTitle>
            </CardHeader>
            <CardContent className="pt-3">
              <div className="flex flex-wrap gap-2">
                {brandColors.map((color, idx) => (
                  <button
                    key={idx}
                    className="w-10 h-10 rounded border-2 border-border hover:border-primary hover:ring-2 hover:ring-primary/20 transition-all shadow-sm"
                    style={{ backgroundColor: color }}
                    onClick={() => {
                      if (selectedObject && selectedObject.type === 'i-text') {
                        updateSelectedObject({ fill: color })
                      }
                    }}
                    title={color}
                  />
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Brand Fonts */}
          <Card className="border-2">
            <CardHeader className="pb-3 border-b">
              <CardTitle className="text-sm font-semibold">Brand Fonts</CardTitle>
            </CardHeader>
            <CardContent className="pt-3 space-y-2">
              {brandFonts.map((font, idx) => (
                <Button
                  key={idx}
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (selectedObject && selectedObject.type === 'i-text') {
                      updateSelectedObject({ fontFamily: font })
                    }
                  }}
                  className="w-full justify-start text-xs border"
                  style={{ fontFamily: font }}
                >
                  {font}
                </Button>
              ))}
            </CardContent>
          </Card>
        </div>

        {/* Center - Canvas */}
        <div className="flex-1 flex flex-col gap-4 min-w-0">
          <Card className="flex-1 flex flex-col overflow-hidden border-2 shadow-lg min-h-0">
            <CardContent 
              ref={canvasContainerRef}
              className="flex-1 p-8 overflow-auto flex items-center justify-center bg-muted/30 min-h-0"
            >
              <div 
                className="relative border-4 border-dashed border-border rounded-lg overflow-hidden shadow-xl bg-white dark:bg-gray-900"
                style={{
                  width: `${canvasDimensions.width * canvasScale}px`,
                  height: `${canvasDimensions.height * canvasScale}px`,
                  aspectRatio: `${canvasDimensions.width} / ${canvasDimensions.height}`,
                  maxWidth: '100%',
                  maxHeight: '100%',
                }}
              >
                <canvas
                  ref={canvasRef}
                  style={{
                    transform: `scale(${canvasScale})`,
                    transformOrigin: 'top left',
                  }}
                />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right sidebar - Properties */}
        <div className="w-64 flex-shrink-0 overflow-y-auto border-l border-border pl-4 min-w-[256px]">
          <Card className="border-2 bg-card">
            <CardHeader className="pb-3 border-b border-border">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-semibold text-foreground">Properties</CardTitle>
                {selectedObject && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={deleteSelected}
                    className="h-6 w-6 text-destructive"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </div>
            </CardHeader>
            <CardContent className="pt-3 space-y-4 max-h-[calc(100vh-12rem)] overflow-y-auto">
              {selectedObject ? (
                <>
                  {selectedObject.type === 'i-text' && (
                    <>
                      <div className="space-y-2">
                        <Label className="text-foreground font-medium text-xs">Text Content</Label>
                        <Input
                          value={(selectedObject as IText).text || ''}
                          onChange={(e) => updateSelectedObject({ text: e.target.value })}
                          className="bg-background border-border text-foreground text-sm"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label className="text-foreground font-medium text-xs">Font Size</Label>
                        <Input
                          type="number"
                          value={Math.round((selectedObject as IText).fontSize || 24)}
                          onChange={(e) => updateSelectedObject({ fontSize: parseInt(e.target.value) || 24 })}
                          className="bg-background border-border text-foreground text-sm"
                        />
                      </div>
                      <div className="space-y-2">
                        <Label className="text-foreground font-medium text-xs">Font Family</Label>
                        <Select
                          value={(selectedObject as IText).fontFamily || brandFonts[0]}
                          onValueChange={(value) => updateSelectedObject({ fontFamily: value })}
                        >
                          <SelectTrigger className="bg-background border-border text-foreground">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {brandFonts.map((font, idx) => (
                              <SelectItem key={idx} value={font}>
                                {font}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="space-y-2">
                        <Label className="text-foreground font-medium text-xs">Text Color</Label>
                        <div className="flex gap-2">
                          <Input
                            type="color"
                            value={(selectedObject as IText).fill as string || '#000000'}
                            onChange={(e) => updateSelectedObject({ fill: e.target.value })}
                            className="w-16 h-10 border-border"
                          />
                          <Input
                            value={(selectedObject as IText).fill as string || '#000000'}
                            onChange={(e) => updateSelectedObject({ fill: e.target.value })}
                            className="flex-1 bg-background border-border text-foreground text-sm"
                          />
                        </div>
                      </div>
                    </>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-2">
                      <Label className="text-foreground font-medium text-xs">X</Label>
                      <Input
                        type="number"
                        value={Math.round(selectedObject.left || 0)}
                        onChange={(e) => updateSelectedObject({ left: parseInt(e.target.value) || 0 })}
                        className="bg-background border-border text-foreground text-sm"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-foreground font-medium text-xs">Y</Label>
                      <Input
                        type="number"
                        value={Math.round(selectedObject.top || 0)}
                        onChange={(e) => updateSelectedObject({ top: parseInt(e.target.value) || 0 })}
                        className="bg-background border-border text-foreground text-sm"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-2">
                      <Label className="text-foreground font-medium text-xs">Width</Label>
                      <Input
                        type="number"
                        value={Math.round((selectedObject.width || 0) * (selectedObject.scaleX || 1))}
                        onChange={(e) => {
                          const newWidth = parseInt(e.target.value) || 0
                          const scaleX = newWidth / (selectedObject.width || 1)
                          updateSelectedObject({ scaleX })
                        }}
                        className="bg-background border-border text-foreground text-sm"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label className="text-foreground font-medium text-xs">Height</Label>
                      <Input
                        type="number"
                        value={Math.round((selectedObject.height || 0) * (selectedObject.scaleY || 1))}
                        onChange={(e) => {
                          const newHeight = parseInt(e.target.value) || 0
                          const scaleY = newHeight / (selectedObject.height || 1)
                          updateSelectedObject({ scaleY })
                        }}
                        className="bg-background border-border text-foreground text-sm"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label className="text-foreground font-medium text-xs">Rotation</Label>
                    <Input
                      type="number"
                      value={Math.round(selectedObject.angle || 0)}
                      onChange={(e) => updateSelectedObject({ angle: parseInt(e.target.value) || 0 })}
                      className="bg-background border-border text-foreground text-sm"
                    />
                  </div>
                </>
              ) : (
                <p className="text-sm text-muted-foreground text-center py-8">
                  Select an element to edit properties
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
