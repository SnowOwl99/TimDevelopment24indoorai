'use client'

/**
 * Brand Shop Management Page
 * Marketing team manages products, categories, and tags for the brand store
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
  ShoppingBag, 
  Plus, 
  Edit, 
  Trash2, 
  CheckCircle2, 
  XCircle, 
  Upload,
  Tag,
  X,
  Search,
  Filter
} from 'lucide-react'
import Image from 'next/image'
import { cn } from '@/lib/utils'
import { useTranslation } from 'react-i18next'

// Types
interface Product {
  id: string
  name: string
  description: string
  price: number
  imageUrl?: string
  productLink?: string
  category: string
  tags: string[]
  status: 'active' | 'inactive'
  createdAt: string
}

interface Category {
  id: string
  name: string
  productCount: number
}

// Available tags
const AVAILABLE_TAGS = [
  { id: 'opsnl', label: 'OPS NL', color: 'bg-blue-500' },
  { id: 'opsde', label: 'OPS DE', color: 'bg-yellow-500' },
  { id: 'opsch', label: 'OPS CH', color: 'bg-red-500' },
  { id: 'opses', label: 'OPS ES', color: 'bg-orange-500' },
  { id: 'opsgb', label: 'OPS GB', color: 'bg-green-500' },
  { id: 'franchise', label: 'Franchise', color: 'bg-purple-500' },
]

// Mock data
const mockCategories: Category[] = [
  { id: '1', name: 'Merchandise', productCount: 12 },
  { id: '2', name: 'Food & Beverages', productCount: 8 },
  { id: '3', name: 'Toys & Games', productCount: 15 },
  { id: '4', name: 'Accessories', productCount: 5 },
  { id: '5', name: 'Seasonal', productCount: 3 },
]

const mockProducts: Product[] = [
  {
    id: '1',
    name: '24Indoor T-Shirt',
    description: 'Comfortable cotton t-shirt with 24Indoor logo',
    price: 24.99,
    imageUrl: '/brands/24indoor/logos/24INDOOR LOGO 1.png',
    productLink: 'https://example.com/product/1',
    category: 'Merchandise',
    tags: ['opsnl', 'opsde', 'franchise'],
    status: 'active',
    createdAt: '2024-01-15',
  },
  {
    id: '2',
    name: 'Branded Water Bottle',
    description: 'Reusable water bottle with brand logo',
    price: 12.99,
    imageUrl: '/brands/24indoor/logos/24INDOOR LOGO 1.png',
    productLink: 'https://example.com/product/2',
    category: 'Accessories',
    tags: ['opsnl', 'opsgb'],
    status: 'active',
    createdAt: '2024-01-20',
  },
  {
    id: '3',
    name: 'Kids Meal Toy Set',
    description: 'Collectible toy set included with kids meals',
    price: 5.99,
    category: 'Toys & Games',
    tags: ['opsnl', 'opsde', 'opsch', 'opses', 'opsgb', 'franchise'],
    status: 'inactive',
    createdAt: '2024-01-10',
  },
]

export default function BrandShopManagementPage() {
  const { t } = useTranslation()
  const [products, setProducts] = useState<Product[]>(mockProducts)
  const [categories, setCategories] = useState<Category[]>(mockCategories)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategory, setSelectedCategory] = useState<string>('all')
  const [selectedStatus, setSelectedStatus] = useState<string>('all')
  const [isAddingProduct, setIsAddingProduct] = useState(false)
  const [editingProduct, setEditingProduct] = useState<Product | null>(null)

  // Form state
  const [formData, setFormData] = useState({
    name: '',
    description: '',
    price: '',
    imageUrl: '',
    productLink: '',
    category: '',
    tags: [] as string[],
    status: 'active' as 'active' | 'inactive',
  })

  // Filter products
  const filteredProducts = products.filter((product) => {
    const matchesSearch = product.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
                         product.description.toLowerCase().includes(searchQuery.toLowerCase())
    const matchesCategory = selectedCategory === 'all' || product.category === selectedCategory
    const matchesStatus = selectedStatus === 'all' || product.status === selectedStatus
    return matchesSearch && matchesCategory && matchesStatus
  })

  // Handle tag toggle
  const toggleTag = (tagId: string) => {
    setFormData((prev) => ({
      ...prev,
      tags: prev.tags.includes(tagId)
        ? prev.tags.filter((t) => t !== tagId)
        : [...prev.tags, tagId],
    }))
  }

  // Handle form submit
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    
    if (editingProduct) {
      // Update existing product
      setProducts((prev) =>
        prev.map((p) =>
          p.id === editingProduct.id
            ? {
                ...p,
                ...formData,
                price: parseFloat(formData.price),
                category: formData.category || p.category,
              }
            : p
        )
      )
      setEditingProduct(null)
    } else {
      // Add new product
      const newProduct: Product = {
        id: Date.now().toString(),
        name: formData.name,
        description: formData.description,
        price: parseFloat(formData.price),
        imageUrl: formData.imageUrl || undefined,
        productLink: formData.productLink || undefined,
        category: formData.category,
        tags: formData.tags,
        status: formData.status,
        createdAt: new Date().toISOString().split('T')[0],
      }
      setProducts((prev) => [...prev, newProduct])
      
      // Update category count
      setCategories((prev) =>
        prev.map((cat) =>
          cat.name === formData.category
            ? { ...cat, productCount: cat.productCount + 1 }
            : cat
        )
      )
    }

    // Reset form
    setFormData({
      name: '',
      description: '',
      price: '',
      imageUrl: '',
      productLink: '',
      category: '',
      tags: [],
      status: 'active',
    })
    setIsAddingProduct(false)
  }

  // Handle edit
  const handleEdit = (product: Product) => {
    setEditingProduct(product)
    setFormData({
      name: product.name,
      description: product.description,
      price: product.price.toString(),
      imageUrl: product.imageUrl || '',
      productLink: product.productLink || '',
      category: product.category,
      tags: product.tags,
      status: product.status,
    })
    setIsAddingProduct(true)
  }

  // Handle delete
  const handleDelete = (productId: string) => {
    if (confirm('Are you sure you want to delete this product?')) {
      const product = products.find((p) => p.id === productId)
      setProducts((prev) => prev.filter((p) => p.id !== productId))
      
      // Update category count
      if (product) {
        setCategories((prev) =>
          prev.map((cat) =>
            cat.name === product.category
              ? { ...cat, productCount: Math.max(0, cat.productCount - 1) }
              : cat
          )
        )
      }
    }
  }

  // Handle status toggle
  const handleToggleStatus = (productId: string) => {
    setProducts((prev) =>
      prev.map((p) =>
        p.id === productId
          ? { ...p, status: p.status === 'active' ? 'inactive' : 'active' }
          : p
      )
    )
  }

  // Handle add category
  const handleAddCategory = (categoryName: string) => {
    if (categoryName && !categories.find((c) => c.name === categoryName)) {
      setCategories((prev) => [
        ...prev,
        { id: Date.now().toString(), name: categoryName, productCount: 0 },
      ])
      setFormData((prev) => ({ ...prev, category: categoryName }))
    }
  }

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div>
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2">
            <ShoppingBag className="h-6 w-6 text-primary" />
            <h1 className="text-3xl font-bold text-foreground">
              {t('pages.brandShopManagement.title', { defaultValue: 'Brand Shop Management' })}
            </h1>
          </div>
          <Button
            onClick={() => {
              setIsAddingProduct(true)
              setEditingProduct(null)
              setFormData({
                name: '',
                description: '',
                price: '',
                imageUrl: '',
                productLink: '',
                category: '',
                tags: [],
                status: 'active',
              })
            }}
            className="gap-2"
          >
            <Plus className="h-4 w-4" />
            Add Product
          </Button>
        </div>
        <p className="text-muted-foreground">
          Manage products, categories, and tags for the brand store. Products will be visible based on their tags.
        </p>
      </div>

      <Tabs defaultValue="products" className="space-y-4">
        <TabsList>
          <TabsTrigger value="products">Products</TabsTrigger>
          <TabsTrigger value="categories">Categories</TabsTrigger>
        </TabsList>

        {/* Products Tab */}
        <TabsContent value="products" className="space-y-4">
          {/* Add/Edit Product Form */}
          {isAddingProduct && (
            <Card>
              <CardHeader>
                <CardTitle>{editingProduct ? 'Edit Product' : 'Add New Product'}</CardTitle>
                <CardDescription>
                  {editingProduct
                    ? 'Update product information and tags'
                    : 'Upload product details, assign to category, and set visibility tags'}
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="name">Product Name *</Label>
                      <Input
                        id="name"
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        required
                        placeholder="e.g., 24Indoor T-Shirt"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="price">Price (€) *</Label>
                      <Input
                        id="price"
                        type="number"
                        step="0.01"
                        value={formData.price}
                        onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                        required
                        placeholder="24.99"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="description">Description *</Label>
                    <Textarea
                      id="description"
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      required
                      placeholder="Product description..."
                      rows={3}
                    />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="imageUrl">Image URL</Label>
                      <div className="flex gap-2">
                        <Input
                          id="imageUrl"
                          value={formData.imageUrl}
                          onChange={(e) => setFormData({ ...formData, imageUrl: e.target.value })}
                          placeholder="https://example.com/image.jpg"
                        />
                        <Button type="button" variant="outline" size="icon">
                          <Upload className="h-4 w-4" />
                        </Button>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        Upload image or paste URL. Images will be stored in the database.
                      </p>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="productLink">Product Link / Backend Connector</Label>
                      <Input
                        id="productLink"
                        value={formData.productLink}
                        onChange={(e) => setFormData({ ...formData, productLink: e.target.value })}
                        placeholder="https://example.com/product or connector ID"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="category">Category *</Label>
                      <div className="flex gap-2">
                        <Select
                          value={formData.category}
                          onValueChange={(value) => {
                            if (value === 'new') {
                              const newCategory = prompt('Enter new category name:')
                              if (newCategory) handleAddCategory(newCategory)
                            } else {
                              setFormData({ ...formData, category: value })
                            }
                          }}
                        >
                          <SelectTrigger>
                            <SelectValue placeholder="Select or create category" />
                          </SelectTrigger>
                          <SelectContent>
                            {categories.map((cat) => (
                              <SelectItem key={cat.id} value={cat.name}>
                                {cat.name} ({cat.productCount})
                              </SelectItem>
                            ))}
                            <SelectItem value="new">+ Create New Category</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="status">Status</Label>
                      <Select
                        value={formData.status}
                        onValueChange={(value) =>
                          setFormData({ ...formData, status: value as 'active' | 'inactive' })
                        }
                      >
                        <SelectTrigger>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="active">Active</SelectItem>
                          <SelectItem value="inactive">Inactive</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>Visibility Tags *</Label>
                    <p className="text-xs text-muted-foreground mb-2">
                      Select tags to control which roles/departments can see this product
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {AVAILABLE_TAGS.map((tag) => (
                        <button
                          key={tag.id}
                          type="button"
                          onClick={() => toggleTag(tag.id)}
                          className={cn(
                            'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium transition-colors',
                            formData.tags.includes(tag.id)
                              ? `${tag.color} text-white`
                              : 'bg-muted text-muted-foreground hover:bg-muted/80'
                          )}
                        >
                          <Tag className="h-3 w-3" />
                          {tag.label}
                          {formData.tags.includes(tag.id) && (
                            <X className="h-3 w-3" />
                          )}
                        </button>
                      ))}
                    </div>
                    {formData.tags.length === 0 && (
                      <p className="text-xs text-destructive">At least one tag is required</p>
                    )}
                  </div>

                  <div className="flex gap-2">
                    <Button type="submit" disabled={formData.tags.length === 0}>
                      {editingProduct ? 'Update Product' : 'Add Product'}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setIsAddingProduct(false)
                        setEditingProduct(null)
                        setFormData({
                          name: '',
                          description: '',
                          price: '',
                          imageUrl: '',
                          productLink: '',
                          category: '',
                          tags: [],
                          status: 'active',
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
                    placeholder="Search products..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10"
                  />
                </div>
                <Select value={selectedCategory} onValueChange={setSelectedCategory}>
                  <SelectTrigger className="w-full md:w-[200px]">
                    <SelectValue placeholder="All Categories" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Categories</SelectItem>
                    {categories.map((cat) => (
                      <SelectItem key={cat.id} value={cat.name}>
                        {cat.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Select value={selectedStatus} onValueChange={setSelectedStatus}>
                  <SelectTrigger className="w-full md:w-[200px]">
                    <SelectValue placeholder="All Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          {/* Products Table */}
          <Card>
            <CardHeader>
              <CardTitle>Products ({filteredProducts.length})</CardTitle>
              <CardDescription>
                Manage all products in the brand store. Products are visible based on their tags.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {filteredProducts.length > 0 ? (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-[100px]">Image</TableHead>
                        <TableHead>Product</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Tags</TableHead>
                        <TableHead>Price</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredProducts.map((product) => (
                        <TableRow key={product.id}>
                          <TableCell>
                            {product.imageUrl ? (
                              <div className="relative w-16 h-16 rounded-md overflow-hidden bg-muted">
                                <Image
                                  src={product.imageUrl}
                                  alt={product.name}
                                  fill
                                  className="object-cover"
                                />
                              </div>
                            ) : (
                              <div className="w-16 h-16 rounded-md bg-muted flex items-center justify-center">
                                <ShoppingBag className="h-6 w-6 text-muted-foreground" />
                              </div>
                            )}
                          </TableCell>
                          <TableCell>
                            <div>
                              <div className="font-medium">{product.name}</div>
                              <div className="text-sm text-muted-foreground line-clamp-1">
                                {product.description}
                              </div>
                            </div>
                          </TableCell>
                          <TableCell>
                            <Badge variant="outline">{product.category}</Badge>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              {product.tags.map((tagId) => {
                                const tag = AVAILABLE_TAGS.find((t) => t.id === tagId)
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
                          <TableCell>€{product.price.toFixed(2)}</TableCell>
                          <TableCell>
                            <Badge
                              variant={product.status === 'active' ? 'default' : 'secondary'}
                            >
                              {product.status === 'active' ? (
                                <span className="flex items-center gap-1">
                                  <CheckCircle2 className="h-3 w-3" />
                                  Active
                                </span>
                              ) : (
                                <span className="flex items-center gap-1">
                                  <XCircle className="h-3 w-3" />
                                  Inactive
                                </span>
                              )}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <div className="flex items-center justify-end gap-2">
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleToggleStatus(product.id)}
                                title={product.status === 'active' ? 'Deactivate' : 'Activate'}
                              >
                                {product.status === 'active' ? (
                                  <XCircle className="h-4 w-4" />
                                ) : (
                                  <CheckCircle2 className="h-4 w-4" />
                                )}
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleEdit(product)}
                                title="Edit"
                              >
                                <Edit className="h-4 w-4" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                onClick={() => handleDelete(product.id)}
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
                  <ShoppingBag className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
                  <p className="text-muted-foreground">
                    {searchQuery || selectedCategory !== 'all' || selectedStatus !== 'all'
                      ? 'No products match your filters.'
                      : 'No products yet. Add your first product to get started.'}
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Categories Tab */}
        <TabsContent value="categories" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Categories</CardTitle>
              <CardDescription>
                Manage product categories. Products can be assigned to categories for organization.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {categories.map((category) => (
                  <Card key={category.id}>
                    <CardHeader>
                      <CardTitle className="text-lg">{category.name}</CardTitle>
                      <CardDescription>{category.productCount} products</CardDescription>
                    </CardHeader>
                  </Card>
                ))}
                <Card className="border-dashed">
                  <CardHeader>
                    <Button
                      variant="outline"
                      className="w-full"
                      onClick={() => {
                        const newCategory = prompt('Enter new category name:')
                        if (newCategory) handleAddCategory(newCategory)
                      }}
                    >
                      <Plus className="h-4 w-4 mr-2" />
                      Add Category
                    </Button>
                  </CardHeader>
                </Card>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  )
}

