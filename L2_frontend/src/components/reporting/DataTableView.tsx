'use client'

/**
 * Data Table View Component
 * Excel-like data table with sorting, filtering, and pagination using TanStack Table
 */

import {
  useReactTable,
  getCoreRowModel,
  getSortedRowModel,
  getPaginationRowModel,
  flexRender,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { ArrowUpDown, ArrowUp, ArrowDown, ChevronLeft, ChevronRight } from 'lucide-react'
import { useState } from 'react'

interface Column {
  key: string
  label: string
  sortable?: boolean
  align?: 'left' | 'right' | 'center'
}

interface DataTableViewProps {
  data: any[]
  columns: Column[]
  title?: string
  description?: string
  isLoading?: boolean
}

export function DataTableView({
  data,
  columns,
  title,
  description,
  isLoading = false,
}: DataTableViewProps) {
  const [sorting, setSorting] = useState<SortingState>([])

  // Create a map for quick column lookup
  const columnMap = new Map(columns.map((col) => [col.key, col]))

  // Convert our column format to TanStack Table column definitions
  const tableColumns: ColumnDef<any>[] = columns.map((col) => ({
    accessorKey: col.key,
    id: col.key, // Explicitly set ID to match accessorKey
    header: ({ column }) => {
      const columnConfig = columnMap.get(column.id)
      const alignClass =
        columnConfig?.align === 'right'
          ? 'text-right'
          : columnConfig?.align === 'center'
          ? 'text-center'
          : 'text-left'

      if (!col.sortable) {
        return <span className={alignClass}>{col.label}</span>
      }

      return (
        <button
          onClick={() => column.toggleSorting(column.getIsSorted() === 'asc')}
          className={`flex items-center hover:text-foreground transition-colors ${alignClass}`}
        >
          {col.label}
          {column.getIsSorted() === false && <ArrowUpDown className="h-4 w-4 ml-1 opacity-50" />}
          {column.getIsSorted() === 'asc' && <ArrowUp className="h-4 w-4 ml-1" />}
          {column.getIsSorted() === 'desc' && <ArrowDown className="h-4 w-4 ml-1" />}
        </button>
      )
    },
    cell: ({ getValue, column }) => {
      const value = getValue()
      const columnConfig = columnMap.get(column.id)
      const alignClass =
        columnConfig?.align === 'right'
          ? 'text-right'
          : columnConfig?.align === 'center'
          ? 'text-center'
          : 'text-left'
      const displayValue =
        value == null
          ? '-'
          : typeof value === 'object'
          ? JSON.stringify(value)
          : String(value)
      return <span className={alignClass}>{displayValue}</span>
    },
  }))

  const table = useReactTable({
    data,
    columns: tableColumns,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    onSortingChange: setSorting,
    state: {
      sorting,
    },
    initialState: {
      pagination: {
        pageSize: 10,
      },
    },
  })

  if (isLoading) {
    return (
      <div className="space-y-2">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    )
  }

  if (!data || data.length === 0) {
    return (
      <div className="text-center py-12">
        <p className="text-muted-foreground">No data available</p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      {(title || description) && (
        <div>
          {title && <h3 className="text-lg font-semibold">{title}</h3>}
          {description && <p className="text-sm text-muted-foreground">{description}</p>}
        </div>
      )}
      <div className="overflow-x-auto">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const columnConfig = columnMap.get(header.column.id)
                  const alignClass =
                    columnConfig?.align === 'right'
                      ? 'text-right'
                      : columnConfig?.align === 'center'
                      ? 'text-center'
                      : 'text-left'
                  return (
                    <TableHead key={header.id} className={alignClass}>
                      {header.isPlaceholder
                        ? null
                        : flexRender(header.column.columnDef.header, header.getContext())}
                    </TableHead>
                  )
                })}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.length ? (
              table.getRowModel().rows.map((row) => (
                <TableRow key={row.id} className="hover:bg-muted/50">
                  {row.getVisibleCells().map((cell) => {
                    const columnConfig = columnMap.get(cell.column.id)
                    const alignClass =
                      columnConfig?.align === 'right'
                        ? 'text-right'
                        : columnConfig?.align === 'center'
                        ? 'text-center'
                        : 'text-left'
                    return (
                      <TableCell key={cell.id} className={alignClass}>
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </TableCell>
                    )
                  })}
                </TableRow>
              ))
            ) : (
              <TableRow>
                <TableCell colSpan={columns.length} className="h-24 text-center">
                  No results.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      {/* Pagination */}
      <div className="flex items-center justify-between">
        <div className="text-sm text-muted-foreground">
          Showing {table.getState().pagination.pageIndex * table.getState().pagination.pageSize + 1} to{' '}
          {Math.min(
            (table.getState().pagination.pageIndex + 1) * table.getState().pagination.pageSize,
            table.getRowCount()
          )}{' '}
          of {table.getRowCount()} results
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
          >
            <ChevronLeft className="h-4 w-4" />
            Previous
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={() => table.nextPage()}
            disabled={!table.getCanNextPage()}
          >
            Next
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  )
}
