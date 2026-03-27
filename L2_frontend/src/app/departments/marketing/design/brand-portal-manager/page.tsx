'use client'

/**
 * Brand Portal Manager Page
 * Manage brand assets, fonts, images, videos, and assign categories and tags
 */

import { useState } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { 
  Image as ImageIcon, 
  Upload, 
  Type, 
  Video, 
  FileText,
  Plus,
  Edit,
  Trash2,
  Search,
  Tag,
  X,
  Instagram,
  Youtube,
  Tv,
  Music
} from 'lucide-react'
import Image from 'next/image'
import { cn } from '@/lib/utils'
import { useTranslation } from 'react-i18next'

// Types
interface BrandAsset {
  id: string
  name: string
  description?: string
  file: string
  fileType: 'image' | 'video' | 'font' | 'poster'
  category: string
  brand: string
  opsTags: string[]
  socialMediaTags: string[]
  createdAt: string
}

interface FontAsset {
  id: string
  name: string
  description?: string
  file: string
  brand: string
  isSignature: boolean
  createdAt: string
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

// Available categories (matching brand portal)
const CATEGORIES = [
  'Image Bank',
  'Fonts',
  'Graphic Elements',
  'Color Numbers',
  'Logo',
  'Videos',
  'Social Media Campaigns',
  'Posters',
]

// OPS tags
const OPS_TAGS = [
  { id: 'opsnl', label: 'OPS NL', color: 'bg-blue-500' },
  { id: 'opsde', label: 'OPS DE', color: 'bg-yellow-500' },
  { id: 'opsch', label: 'OPS CH', color: 'bg-red-500' },
  { id: 'opses', label: 'OPS ES', color: 'bg-orange-500' },
  { id: 'opsgb', label: 'OPS GB', color: 'bg-green-500' },
  { id: 'franchise', label: 'Franchise', color: 'bg-purple-500' },
]

// Social media icons
const SOCIAL_MEDIA_ICONS = [
  { id: 'tiktok', label: 'TikTok', icon: Music, color: 'bg-black' },
  { id: 'instagram', label: 'Instagram', icon: Instagram, color: 'bg-gradient-to-br from-purple-500 via-pink-500 to-orange-500' },
  { id: 'youtube', label: 'YouTube', icon: Youtube, color: 'bg-red-600' },
  { id: 'tv', label: 'TV', icon: Tv, color: 'bg-blue-600' },
]

// Mock data
const mockAssets: BrandAsset[] = [
  {
    id: '1',
    name: 'Summer Campaign Image',
    description: 'Main image for summer campaign',
    file: '/brands/24indoor/logos/24INDOOR LOGO 1.png',
    fileType: 'image',
    category: 'Image Bank',
    brand: '24Indoor',
    opsTags: ['opsnl', 'opsde'],
    socialMediaTags: ['instagram', 'tiktok'],
    createdAt: '2024-01-15',
  },
  {
    id: '2',
    name: 'Brand Video 2024',
    description: 'Annual brand video',
    file: '/brands/24indoor/logos/24INDOOR LOGO 1.png',
    fileType: 'video',
    category: 'Videos',
    brand: '24Indoor',
    opsTags: ['opsnl', 'opsde', 'opsch', 'opses', 'opsgb', 'franchise'],
    socialMediaTags: ['youtube', 'tv'],
    createdAt: '2024-01-20',
  },
]

const mockFonts: FontAsset[] = [
  {
    id: '1',
    name: 'Roboto Bold',
    description: 'Main header font',
    file: '/brands/24indoor/fonts/Roboto-Bold.ttf',
    brand: '24Indoor',
    isSignature: true,
    createdAt: '2024-01-10',
  },
]

export default function BrandPortalManagerPage() {
  const { t } = useTranslation()
  const [assets, setAssets] = useState<BrandAsset[]>(mockAssets)
  const [fonts, setFonts] = useState<FontAsset[]>(mockFonts)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedBrand, setSelectedBrand] = useState<string>('all')
  const [selectedCategory, setSelectedCategory] = useState<string>('all')
  const [isAddingAsset, setIsAddingAsset] = useState(false)
  const [isAddingFont, setIsAddingFont] = useState(false)
  const [editingAsset, setEditingAsset] = useState<BrandAsset | null>(null)
  const [editingFont, setEditingFont] = useState<FontAsset | null>(null)

  // Form state for assets
  const [assetFormData, setAssetFormData] = useState({
    name: '',
    description: '',
    file: '',
    fileType: 'image' as BrandAsset['fileType'],
    category: '',
    brand: '',
    opsTags: [] as string[],
    socialMediaTags: [] as string[],
  })

  // Form state for fonts
  const [fontFormData, setFontFormData] = useState({
    name: '',
    description: '',
    file: '',
    brand: '',
    isSignature: false,
  })

  // Filter assets
  const filteredAssets = assets.filter((asset) => {
    const matchesSearch = asset.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                         asset.description?.toLowerCase().includes(searchQuery.toLowerCase())
    const matchesBrand = selectedBrand === 'all' || asset.brand === selectedBrand
    const matchesCategory = selectedCategory === 'all' || asset.category === selectedCategory
    return matchesSearch && matchesBrand && matchesCategory
  })

  // Toggle OPS tag
  const toggleOPSTag = (tagId: string) => {
    setAssetFormData((prev) => ({
      ...prev,
      opsTags: prev.opsTags.includes(tagId)
        ? prev.opsTags.filter((t) => t !== tagId)
        : [...prev.opsTags, tagId],
    }))
  }

  // Toggle social media tag
  const toggleSocialMediaTag = (tagId: string) => {
    setAssetFormData((prev) => ({
      ...prev,
      socialMediaTags: prev.socialMediaTags.includes(tagId)
        ? prev.socialMediaTags.filter((t) => t !== tagId)
        : [...prev.socialMediaTags, tagId],
    }))
  }

  // Handle asset submit
  const handleAssetSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    
    if (editingAsset) {
      setAssets((prev) =>
        prev.map((a) =>
          a.id === editingAsset.id
            ? { ...a, ...assetFormData, file: assetFormData.file || a.file }
            : a
        )
      )
      setEditingAsset(null)
    } else {
      const newAsset: BrandAsset = {
        id: Date.now().toString(),
        ...assetFormData,
        createdAt: new Date().toISOString().split('T')[0],
      }
      setAssets((prev) => [...prev, newAsset])
    }

    setAssetFormData({
      name: '',
      description: '',
      file: '',
      fileType: 'image',
      category: '',
      brand: '',
      opsTags: [],
      socialMediaTags: [],
    })
    setIsAddingAsset(false)
  }

  // Handle font submit
  const handleFontSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    
    if (editingFont) {
      setFonts((prev) =>
        prev.map((f) =>
          f.id === editingFont.id
            ? { ...f, ...fontFormData, file: fontFormData.file || f.file }
            : f
        )
      )
      setEditingFont(null)
    } else {
      const newFont: FontAsset = {
        id: Date.now().toString(),
        ...fontFormData,
        createdAt: new Date().toISOString().split('T')[0],
      }
      setFonts((prev) => [...prev, newFont])
    }

    setFontFormData({
      name: '',
      description: '',
      file: '',
      brand: '',
      isSignature: false,
    })
    setIsAddingFont(false)
  }

  // Handle edit asset
  const handleEditAsset = (asset: BrandAsset) => {
    setEditingAsset(asset)
    setAssetFormData({
      name: asset.name,
      description: asset.description || '',
      file: asset.file,
      fileType: asset.fileType,
      category: asset.category,
      brand: asset.brand,
      opsTags: asset.opsTags,
      socialMediaTags: asset.socialMediaTags,
    })
    setIsAddingAsset(true)
  }

  // Handle edit font
  const handleEditFont = (font: FontAsset) => {
    setEditingFont(font)
    setFontFormData({
      name: font.name,
      description: font.description || '',
      file: font.file,
      brand: font.brand,
      isSignature: font.isSignature,
    })
    setIsAddingFont(true)
  }

  // Handle delete asset
  const handleDeleteAsset = (assetId: string) => {
    if (confirm('Are you sure you want to delete this asset?')) {
      setAssets((prev) => prev.filter((a) => a.id !== assetId))
    }
  }

  // Handle delete font
  const handleDeleteFont = (fontId: string) => {
    if (confirm('Are you sure you want to delete this font?')) {
      setFonts((prev) => prev.filter((f) => f.id !== fontId))
    }
  }

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-6 w-6 text-primary" />
            <h1 className="text-3xl font-bold text-foreground">
              {t('pages.brandPortalManager.title', { defaultValue: 'Brand Portal Manager' })}
            </h1>
          </div>
        </div>
        <p className="text-muted-foreground">
          Manage brand assets, fonts, images, videos, and posters. Assign categories and tags for organization.
        </p>
      </div>

      <Tabs defaultValue="assets" className="space-y-4">
        <TabsList>
          <TabsTrigger value="assets">Assets</TabsTrigger>
          <TabsTrigger value="fonts">Fonts</TabsTrigger>
        </TabsList>

        {/* Assets Tab */}
        <TabsContent value="assets" className="space-y-4">
          {/* Add/Edit Asset Form */}
          {isAddingAsset && (
            <Card>
              <CardHeader>
                <CardTitle>{editingAsset ? 'Edit Asset' : 'Add New Asset'}</CardTitle>
                <CardDescription>
                  Upload images, videos, or posters and assign categories and tags
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleAssetSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="asset-name">Asset Name *</Label>
                      <Input
                        id="asset-name"
                        value={assetFormData.name}
                        onChange={(e) => setAssetFormData({ ...assetFormData, name: e.target.value })}
                        required
                        placeholder="e.g., Summer Campaign Image"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="asset-brand">Brand *</Label>
                      <Select
                        value={assetFormData.brand}
                        onValueChange={(value) => setAssetFormData({ ...assetFormData, brand: value })}
                        required
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select brand" />
                        </SelectTrigger>
                        <SelectContent>
                          {BRANDS.map((brand) => (
                            <SelectItem key={brand} value={brand}>
                              {brand}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="asset-description">Description</Label>
                    <Textarea
                      id="asset-description"
                      value={assetFormData.description}
                      onChange={(e) => setAssetFormData({ ...assetFormData, description: e.target.value })}
                      placeholder="Asset description..."
                      rows={2}
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="asset-file">File *</Label>
                      <div className="flex gap-2">
                        <Input
                          id="asset-file"
                          value={assetFormData.file}
                          onChange={(e) => setAssetFormData({ ...assetFormData, file: e.target.value })}
                          placeholder="File path or URL"
                        />
                        <Button type="button" variant="outline" size="icon">
                          <Upload className="h-4 w-4" />
                        </Button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Upload file or paste URL. Files will be stored in the database.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="asset-type">File Type *</Label>
                      <Select
                        value={assetFormData.fileType}
                        onValueChange={(value) =>
                          setAssetFormData({ ...assetFormData, fileType: value as BrandAsset['fileType'] })
                        }
                        required
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="image">Image</SelectItem>
                          <SelectItem value="video">Video</SelectItem>
                          <SelectItem value="poster">Poster</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="asset-category">Category *</Label>
                    <Select
                      value={assetFormData.category}
                      onValueChange={(value) => setAssetFormData({ ...assetFormData, category: value })}
                      required
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select category" />
                      </SelectTrigger>
                      <SelectContent>
                        {CATEGORIES.map((cat) => (
                          <SelectItem key={cat} value={cat}>
                            {cat}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="space-y-2">
                    <Label>OPS Tags</Label>
                    <p className="text-xs text-muted-foreground mb-2">
                      Select tags to control visibility by region/role
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {OPS_TAGS.map((tag) => (
                        <button
                          key={tag.id}
                          type="button"
                          onClick={() => toggleOPSTag(tag.id)}
                          className={cn(
                            'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-colors',
                            assetFormData.opsTags.includes(tag.id)
                              ? `${tag.color} text-white`
                              : 'bg-muted text-muted-foreground hover:bg-muted/80'
                          )}
                        >
                          <Tag className="h-3 w-3" />
                          {tag.label}
                          {assetFormData.opsTags.includes(tag.id) && (
                            <X className="h-3 w-3" />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>

                  {(assetFormData.fileType === 'image' || assetFormData.fileType === 'video') && (
                    <div className="space-y-2">
                      <Label>Social Media Tags</Label>
                      <p className="text-xs text-muted-foreground mb-2">
                        Tag assets for social media platforms. Icons will be visible in brand portal.
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {SOCIAL_MEDIA_ICONS.map((social) => {
                          const Icon = social.icon
                          return (
                            <button
                              key={social.id}
                              type="button"
                              onClick={() => toggleSocialMediaTag(social.id)}
                              className={cn(
                                'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-colors',
                                assetFormData.socialMediaTags.includes(social.id)
                                  ? `${social.color} text-white`
                                  : 'bg-muted text-muted-foreground hover:bg-muted/80'
                              )}
                            >
                              <Icon className="h-3 w-3" />
                              {social.label}
                              {assetFormData.socialMediaTags.includes(social.id) && (
                                <X className="h-3 w-3" />
                              )}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  <div className="flex gap-2">
                    <Button type="submit">
                      {editingAsset ? 'Update Asset' : 'Add Asset'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setIsAddingAsset(false)
                        setEditingAsset(null)
                        setAssetFormData({
                          name: '',
                          description: '',
                          file: '',
                          fileType: 'image',
                          category: '',
                          brand: '',
                          opsTags: [],
                          socialMediaTags: [],
                        })
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {/* Filters */}
          <Card>
            <CardContent className="pt-6">
              <div className="flex flex-col md:flex-row gap-4">
                <div className="flex-1 relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search assets..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10"
                  />
                </div>
                <Select value={selectedBrand} onValueChange={setSelectedBrand}>
                  <SelectTrigger className="w-full md:w-[200px]">
                    <SelectValue placeholder="All Brands" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Brands</SelectItem>
                    {BRANDS.map((brand) => (
                      <SelectItem key={brand} value={brand}>
                        {brand}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                  <SelectTrigger className="w-full md:w-[200px]">
                    <SelectValue placeholder="All Categories" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Categories</SelectItem>
                    {CATEGORIES.map((cat) => (
                      <SelectItem key={cat} value={cat}>
                        {cat}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {!isAddingAsset && (
                  <Button onClick={() => setIsAddingAsset(true)} className="gap-2">
                    <Plus className="h-4 w-4" />
                    Add Asset
                  </Button>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Assets Table */}
          <Card>
            <CardHeader>
              <CardTitle>Assets ({filteredAssets.length})</CardTitle>
              <CardDescription>
                Manage brand assets. Tags control visibility in brand portal.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {filteredAssets.length > 0 ? (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[100px]">Preview</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Brand</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Type</TableHead>
                        <TableHead>OPS Tags</TableHead>
                        <TableHead>Social Tags</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredAssets.map((asset) => (
                        <TableRow key={asset.id}>
                          <TableCell>
                            {asset.fileType === 'image' ? (
                              <div className="relative w-16 h-16 rounded-md overflow-hidden bg-muted">
                                <Image
                                  src={asset.file}
                                  alt={asset.name}
                                  fill
                                  className="object-cover"
                                />
                              </div>
                            ) : asset.fileType === 'video' ? (
                              <div className="w-16 h-16 rounded-md bg-muted flex items-center justify-center">
                                <Video className="h-6 w-6 text-muted-foreground" />
                              </div>
                            ) : (
                              <div className="w-16 h-16 rounded-md bg-muted flex items-center justify-center">
                                <FileText className="h-6 w-6 text-muted-foreground" />
                              </div>
                            )}
                          </TableCell>
                          <TableCell>
                            <div>
                              <div className="font-medium">{asset.name}</div>
                              {asset.description && (
                                <div className="text-sm text-muted-foreground line-clamp-1">
                                  {asset.description}
                                </div>
                              )}
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">{asset.brand}</Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">{asset.category}</Badge>
                          </TableCell>
                          <TableCell>
                            <Badge variant="secondary">{asset.fileType}</Badge>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              {asset.opsTags.map((tagId) => {
                                const tag = OPS_TAGS.find((t) => t.id === tagId)
                                return tag ? (
                                  <Badge
                                    key={tagId}
                                    variant="default"
                                    className={`${tag.color} text-white text-xs`}
                                  >
                                    {tag.label}
                                  </Badge>
                                ) : null
                              })}
                            </div>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              {asset.socialMediaTags.map((socialId) => {
                                const social = SOCIAL_MEDIA_ICONS.find((s) => s.id === socialId)
                                if (!social) return null
                                const Icon = social.icon
                                return (
                                  <Badge
                                    key={socialId}
                                    variant="default"
                                    className={`${social.color} text-white text-xs`}
                                  >
                                    <Icon className="h-3 w-3 mr-1" />
                                    {social.label}
                                  </Badge>
                                )
                              })}
                            </div>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleEditAsset(asset)}
                                title="Edit"
                              >
                                <Edit className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleDeleteAsset(asset.id)}
                                title="Delete"
                              >
                                <Trash2 className="h-4 w-4 text-destructive" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <div className="text-center py-12">
                  <ImageIcon className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">
                    {searchQuery || selectedBrand !== 'all' || selectedCategory !== 'all'
                      ? 'No assets match your filters.'
                      : 'No assets yet. Add your first asset to get started.'}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Fonts Tab */}
        <TabsContent value="fonts" className="space-y-4">
          {/* Add/Edit Font Form */}
          {isAddingFont && (
            <Card>
              <CardHeader>
                <CardTitle>{editingFont ? 'Edit Font' : 'Add New Font'}</CardTitle>
                <CardDescription>
                  Upload font files and mark signature fonts for brands
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleFontSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="font-name">Font Name *</Label>
                      <Input
                        id="font-name"
                        value={fontFormData.name}
                        onChange={(e) => setFontFormData({ ...fontFormData, name: e.target.value })}
                        required
                        placeholder="e.g., Roboto Bold"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="font-brand">Brand *</Label>
                      <Select
                        value={fontFormData.brand}
                        onValueChange={(value) => setFontFormData({ ...fontFormData, brand: value })}
                        required
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select brand" />
                        </SelectTrigger>
                        <SelectContent>
                          {BRANDS.map((brand) => (
                            <SelectItem key={brand} value={brand}>
                              {brand}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="font-description">Description</Label>
                    <Textarea
                      id="font-description"
                      value={fontFormData.description}
                      onChange={(e) => setFontFormData({ ...fontFormData, description: e.target.value })}
                      placeholder="Font description (e.g., Main header font)"
                      rows={2}
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="font-file">Font File *</Label>
                    <div className="flex gap-2">
                      <Input
                        id="font-file"
                        value={fontFormData.file}
                        onChange={(e) => setFontFormData({ ...fontFormData, file: e.target.value })}
                        placeholder="Font file path or URL (.ttf, .otf, .woff)"
                      />
                      <Button type="button" variant="outline" size="icon">
                        <Upload className="h-4 w-4" />
                      </Button>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Upload font file (.ttf, .otf, .woff). Files will be stored in the database.
                    </p>
                  </div>

                  <div className="flex items-center space-x-2">
                    <input
                      type="checkbox"
                      id="font-signature"
                      checked={fontFormData.isSignature}
                      onChange={(e) =>
                        setFontFormData({ ...fontFormData, isSignature: e.target.checked })
                      }
                      className="h-4 w-4 rounded border-gray-300"
                    />
                    <Label htmlFor="font-signature" className="text-sm font-normal">
                      Mark as signature font for this brand
                    </Label>
                  </div>

                  <div className="flex gap-2">
                    <Button type="submit">
                      {editingFont ? 'Update Font' : 'Add Font'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setIsAddingFont(false)
                        setEditingFont(null)
                        setFontFormData({
                          name: '',
                          description: '',
                          file: '',
                          brand: '',
                          isSignature: false,
                        })
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {!isAddingFont && (
            <div className="flex justify-end">
              <Button onClick={() => setIsAddingFont(true)} className="gap-2">
                <Plus className="h-4 w-4" />
                Add Font
              </Button>
            </div>
          )}

          {/* Fonts Table */}
          <Card>
            <CardHeader>
              <CardTitle>Fonts ({fonts.length})</CardTitle>
              <CardDescription>
                Manage brand fonts. Signature fonts are highlighted.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {fonts.length > 0 ? (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Font Name</TableHead>
                        <TableHead>Brand</TableHead>
                        <TableHead>Description</TableHead>
                        <TableHead>Signature</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {fonts.map((font) => (
                        <TableRow key={font.id}>
                          <TableCell className="font-medium">{font.name}</TableCell>
                          <TableCell>
                            <Badge variant="outline">{font.brand}</Badge>
                          </TableCell>
                          <TableCell className="text-muted-foreground">
                            {font.description || '-'}
                          </TableCell>
                          <TableCell>
                            {font.isSignature ? (
                              <Badge variant="default">Signature</Badge>
                            ) : (
                              <Badge variant="secondary">Standard</Badge>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleEditFont(font)}
                                title="Edit"
                              >
                                <Edit className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleDeleteFont(font.id)}
                                title="Delete"
                              >
                                <Trash2 className="h-4 w-4 text-destructive" />
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <div className="text-center py-12">
                  <Type className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">No fonts yet. Add your first font to get started.</p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

