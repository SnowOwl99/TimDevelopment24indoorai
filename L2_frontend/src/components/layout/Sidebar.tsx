'use client'

/**
 * Sidebar Navigation - Collapsible sidebar with Start menu
 * Filters menu items based on user permissions
 */

import { useState, useEffect } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { cn } from '@/lib/utils'
import { useSidebar } from '@/contexts/SidebarContext'
import { usePermissions } from '@/hooks/usePermissions'
import { useDepartmentAccess } from '@/hooks/useDepartmentAccess'
import { useTranslation } from 'react-i18next'

interface NavItem {
  name: string
  href: string
  icon: React.ReactNode
  children?: NavItem[]
  permission?: string // Optional permission required to see this item
}

const navigation: NavItem[] = [
  {
    name: 'Start',
    href: '/start',
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
      </svg>
    ),
    children: [
      {
        name: 'FAQ',
        href: '/start/faq',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        ),
      },
      {
        name: 'Manuals and guidelines',
        href: '/start/manuals',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        ),
      },
      {
        name: 'Brand portal',
        href: '/start/brand-portal',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
        ),
      },
      {
        name: 'Brand Store',
        href: '/start/brand-store',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
          </svg>
        ),
      },
    ],
  },
  {
    name: 'Reporting',
    href: '/reporting',
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
      </svg>
    ),
    children: [
      {
        name: 'Dashboards',
        href: '/reporting/dashboards',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
          </svg>
        ),
      },
      {
        name: 'Reports',
        href: '/reporting/reports',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        ),
      },
      {
        name: 'Data pull',
        href: '/reporting/data-pull',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
          </svg>
        ),
      },
    ],
  },
  {
    name: 'Analytics',
    href: '/analytics',
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
      </svg>
    ),
    children: [
      {
        name: 'AI Analytics',
        href: '/analytics/ai-analytics',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
          </svg>
        ),
      },
      {
        name: 'Actionable insights',
        href: '/analytics/actionable-insights',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
          </svg>
        ),
      },
    ],
  },
  {
    name: 'Departments',
    href: '/departments',
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
      </svg>
    ),
    children: [
      {
        name: 'Finance',
        href: '/departments/finance',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        ),
        children: [
          {
            name: 'Kanban Board',
            href: '/departments/finance/kanban',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              </svg>
            ),
          },
          {
            name: 'Contract Register',
            href: '/departments/finance/contracts',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
              </svg>
            ),
          },
          {
            name: 'Invoice Router',
            href: '/departments/finance/invoice-router',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
            ),
          },
        ],
      },
      {
        name: 'HR',
        href: '/departments/hr',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5V4H2v16h5m10 0v-6a2 2 0 00-2-2H9a2 2 0 00-2 2v6m10 0H7m3-10h4m-4 4h4" />
          </svg>
        ),
        children: [
          {
            name: 'Kanban Board',
            href: '/departments/hr/kanban',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              </svg>
            ),
          },
          {
            name: 'Dashboard',
            href: '/departments/hr/dashboard',
            permission: 'hr-overview.read',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
              </svg>
            ),
          },
          {
            name: 'Employee Management',
            href: '/departments/hr/employee-management',
            permission: 'hr-overview.read',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
              </svg>
            ),
          },
        ],
      },
      {
        name: 'IT & Development',
        href: '/departments/it-development',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
          </svg>
        ),
        children: [
          {
            name: 'Kanban Board',
            href: '/departments/it-development/kanban',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              </svg>
            ),
          },
          {
            name: 'Ideas Board',
            href: '/departments/it-development/ideas',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
              </svg>
            ),
          },
        ],
      },
      {
        name: 'Ops',
        href: '/departments/ops',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
          </svg>
        ),
        children: [
          {
            name: 'Kanban Board',
            href: '/departments/ops/kanban',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              </svg>
            ),
          },
          {
            name: 'Facilities Ticketing',
            href: '/departments/ops/facilities-ticketing',
            permission: 'ops-facilities-ticketing.read',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 7a2 2 0 012-2h12a2 2 0 012 2v3a2 2 0 010 4v3a2 2 0 01-2 2H6a2 2 0 01-2-2v-3a2 2 0 010-4V7z" />
              </svg>
            ),
          },
          {
            name: 'Employee Management',
            href: '/departments/ops/employee-management',
            permission: 'hr-employee-management.read',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
              </svg>
            ),
          },
        ],
      },
      {
        name: 'Facilities',
        href: '/departments/facilities',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 21h18M5 21V8l7-5 7 5v13M9 14h6M9 18h6" />
          </svg>
        ),
        children: [
          {
            name: 'Kanban Board',
            href: '/departments/facilities/kanban',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" />
              </svg>
            ),
          },
          {
            name: 'Matrix',
            href: '/departments/facilities/matrix',
            permission: 'facilities-matrix.read',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 4h16v16H4V4zm5 0v16M15 4v16M4 9h16M4 15h16" />
              </svg>
            ),
          },
          {
            name: 'Tickets',
            href: '/departments/facilities/tickets',
            permission: 'facilities-tickets.read',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 7a2 2 0 012-2h12a2 2 0 012 2v3a2 2 0 010 4v3a2 2 0 01-2 2H6a2 2 0 01-2-2v-3a2 2 0 010-4V7z" />
              </svg>
            ),
          },
          {
            name: 'Preventive Tasks',
            href: '/departments/facilities/preventive',
            permission: 'facilities-tickets.read',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
              </svg>
            ),
          },
        ],
      },
      {
        name: 'Marketing',
        href: '/departments/marketing',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z" />
          </svg>
        ),
        children: [
          {
            name: 'Brand Management',
            href: '/departments/marketing/brand-management',
            permission: 'marketing.brands.read',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M7 21a4 4 0 01-4-4V5a2 2 0 012-2h4a2 2 0 012 2v12a4 4 0 01-4 4zm0 0h12a2 2 0 002-2v-4a2 2 0 00-2-2h-2.343M11 7.343l1.657-1.657a2 2 0 012.828 0l2.829 2.829a2 2 0 010 2.828l-8.486 8.485M7 17h.01" />
              </svg>
            ),
            children: [
              {
                name: 'Brand mapping',
                href: '/departments/marketing/brand-management/brand-mapping',
                icon: (
                  <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
                  </svg>
                ),
              },
              {
                name: 'Brand asset management',
                href: '/departments/marketing/brand-management/asset-management',
                icon: (
                  <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                    <path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                  </svg>
                ),
              },
            ],
          },
        ],
      },
      {
        name: 'Commerce',
        href: '/departments/commerce',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z" />
          </svg>
        ),
        children: [
          {
            name: 'Sales Forecasting Tool',
            href: '/departments/commerce/sales-forecasting',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
              </svg>
            ),
          },
          {
            name: 'Pricing Optimizer',
            href: '/departments/commerce/pricing-optimizer',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            ),
          },
          {
            name: 'E-commerce Platform Connector',
            href: '/departments/commerce/ecommerce-connector',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
              </svg>
            ),
          },
          {
            name: 'Payment Processor Integration',
            href: '/departments/commerce/payment-connector',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h18M7 15h1m4 0h1m-7 4h12a3 3 0 003-3V8a3 3 0 00-3-3H6a3 3 0 00-3 3v8a3 3 0 003 3z" />
              </svg>
            ),
          },
        ],
      },
      {
        name: 'Service Centre/Sales',
        href: '/departments/service-centre',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z" />
          </svg>
        ),
        children: [
          {
            name: 'Ticket Management System',
            href: '/departments/service-centre/ticket-management',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
              </svg>
            ),
          },
          {
            name: 'CRM Integration',
            href: '/departments/service-centre/crm-connector',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
              </svg>
            ),
          },
          {
            name: 'Live Chat Connector',
            href: '/departments/service-centre/live-chat-connector',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
            ),
          },
          {
            name: 'Feedback Collection Tool',
            href: '/departments/service-centre/feedback-collector',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
              </svg>
            ),
          },
        ],
      },
      {
        name: 'HQ Expansion',
        href: '/departments/hq-expansion',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
          </svg>
        ),
        children: [
          {
            name: 'Project Management Tool',
            href: '/departments/hq-expansion/project-management',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            ),
          },
          {
            name: 'Approval Workflow',
            href: '/departments/hq-expansion/approval-workflow',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            ),
          },
          {
            name: 'Location Planning',
            href: '/departments/hq-expansion/location-planning',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z" />
                <path strokeLinecap="round" strokeLinejoin="round" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z" />
              </svg>
            ),
          },
          {
            name: 'Project Management Software Connector',
            href: '/departments/hq-expansion/project-software-connector',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
              </svg>
            ),
          },
          {
            name: 'Vendor Management Connector',
            href: '/departments/hq-expansion/vendor-connector',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
              </svg>
            ),
          },
        ],
      },
    ],
  },
  {
    name: 'Admin',
    href: '/admin',
    icon: (
      <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
        <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
    // Show Admin section if user has any admin permission
    permission: 'roles.read', // Will check if user has any admin permission
    children: [
      {
        name: 'Role management',
        href: '/admin/role-management',
        permission: 'roles.read', // Required to see this menu item
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
          </svg>
        ),
      },
      {
        name: 'User management',
        href: '/admin/user-management',
        permission: 'users.read', // Required to see this menu item
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.354a4 4 0 110 5.292M15 21H3v-1a6 6 0 0112 0v1zm0 0h6v-1a6 6 0 00-9-5.197M13 7a4 4 0 11-8 0 4 4 0 018 0z" />
          </svg>
        ),
      },
      {
        name: 'Venue management',
        href: '/admin/venue-management',
        permission: 'admin.venues.read', // Required to see this menu item
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
          </svg>
        ),
      },
      {
        name: 'Integrations',
        href: '/admin/integrations',
        permission: 'admin.integrations.read',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
          </svg>
        ),
      },
      {
        name: 'Email',
        href: '/admin/email',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
          </svg>
        ),
        children: [
          {
            name: 'Templates',
            href: '/admin/email-templates',
            permission: 'admin.email.read',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
              </svg>
            ),
          },
          {
            name: 'Builder',
            href: '/admin/email-builder',
            permission: 'admin.email.write',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
            ),
          },
          {
            name: 'Mailing Rules',
            href: '/admin/mailing-rules',
            permission: 'admin.mailing.read',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
              </svg>
            ),
          },
        ],
      },
      {
        name: 'Job Control',
        href: '/admin/job-control',
        permission: 'admin.job_control.read',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
        ),
        children: [
          {
            name: 'Jobs',
            href: '/admin/job-control/jobs',
            permission: 'admin.job_control.read',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-3 7h3m-3 4h3m-6-4h.01M9 16h.01" />
              </svg>
            ),
          },
          {
            name: 'Schedules',
            href: '/admin/job-control/schedules',
            permission: 'admin.job_control.read',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
            ),
          },
          {
            name: 'Runs',
            href: '/admin/job-control/runs',
            permission: 'admin.job_control.read',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            ),
          },
          {
            name: 'Capacity',
            href: '/admin/job-control/capacity',
            permission: 'admin.job_control.read',
            icon: (
              <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
              </svg>
            ),
          },
        ],
      },
      {
        name: 'Session management',
        href: '/admin/session-management',
        icon: (
          <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        ),
      },
    ],
  },
]

export function Sidebar() {
  const pathname = usePathname()
  const { isOpen } = useSidebar()
  const { hasPermission, hasAnyPermission } = usePermissions()
  const { canAccessDepartment } = useDepartmentAccess()
  const { t } = useTranslation()
  const [openSubmenus, setOpenSubmenus] = useState<Set<string>>(new Set())

  const toNavKey = (name: string): string =>
    `navigation.${name
      .toLowerCase()
      .replace(/&/g, 'and')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')}`

  const navLabel = (name: string): string =>
    t(toNavKey(name), { defaultValue: name })

  // Filter navigation items based on permissions and department access
  const filterNavItems = (items: NavItem[], isDepartmentsParent = false): NavItem[] => {
    return items
      .map((item) => {
        // Department access: only show department links the user is allowed to see
        if (isDepartmentsParent && item.href?.startsWith('/departments/')) {
          const slug = item.href.replace(/^\/departments\/?/, '').split('/')[0]
          if (!slug || !canAccessDepartment(slug)) return null
        }

        // Special handling for Admin section - show if user has any admin permission
        if (item.name === 'Admin' && item.permission) {
          const hasAdminAccess = hasAnyPermission(['roles.read', 'users.read', 'permissions.read', 'admin.venues.read', 'admin.job_control.read', 'admin.integrations.read', 'admin.email.read', 'admin.mailing.read'])
          if (!hasAdminAccess) return null
        } else if (item.permission) {
          if (!hasPermission(item.permission)) return null
        }

        // Recursively filter children
        if (item.children) {
          const isDepartments = item.name === 'Departments'
          const filteredChildren = filterNavItems(item.children, isDepartments)
          // Always show the Departments header; underneath show only the department(s) the user can access
          if (isDepartments) {
            return { ...item, children: filteredChildren }
          }
          if (filteredChildren.length > 0) {
            return { ...item, children: filteredChildren }
          }
          return null
        }
        return item
      })
      .filter((item): item is NavItem => item !== null)
  }

  const filteredNavigation = filterNavItems(navigation)

  // Automatically open parent submenus when a child route is active
  useEffect(() => {
    const newOpenSubmenus = new Set<string>()
    
    // Walk nav and open all parent menus that contain the current path (including 3+ levels)
    navigation.forEach((item) => {
      if (!item.children) return
      const isParentActive = pathname === item.href || (item.href && pathname?.startsWith(item.href + '/'))
      let hasActiveDescendant = false
      item.children.forEach((child) => {
        const isChildActive = pathname === child.href || pathname?.startsWith(child.href + '/')
        if (isChildActive) hasActiveDescendant = true
        if (isChildActive && child.children?.length) {
          newOpenSubmenus.add(`${item.name}-${child.name}`)
          child.children.forEach((grandchild) => {
            const isGrandchildActive = pathname === grandchild.href || pathname?.startsWith(grandchild.href + '/')
            if (isGrandchildActive) hasActiveDescendant = true
            if (isGrandchildActive && grandchild.children?.length) {
              newOpenSubmenus.add(`${item.name}-${child.name}-${grandchild.name}`)
            }
          })
        }
      })
      if (isParentActive || hasActiveDescendant) {
        newOpenSubmenus.add(item.name)
      }
    })
    
    setOpenSubmenus((prev) => {
      const merged = new Set(prev)
      newOpenSubmenus.forEach((name) => merged.add(name))
      return merged
    })
  }, [pathname])

  const toggleSubmenu = (e: React.MouseEvent, name: string) => {
    e.preventDefault()
    e.stopPropagation()
    setOpenSubmenus((prev) => {
      const next = new Set(prev)
      if (next.has(name)) {
        next.delete(name)
      } else {
        next.add(name)
      }
      return next
    })
  }

  const isSubmenuOpen = (name: string) => {
    // Check if this submenu is directly open, or if any child submenu is open
    if (openSubmenus.has(name)) return true
    // Check if any open submenu starts with this name (indicating a child is open)
    for (const openName of openSubmenus) {
      if (openName.startsWith(`${name}-`)) {
        return true
      }
    }
    return false
  }

  if (!isOpen) {
    return null
  }

  return (
    <aside className="fixed left-0 top-14 bottom-0 w-64 flex flex-col border-r border-border bg-card z-40 transition-transform">
      <div className="flex-1 flex flex-col min-h-0 overflow-y-auto scrollbar-sidebar">
        <nav className="flex-1 px-3 py-4 space-y-1">
          {filteredNavigation.map((item) => {
            const isActive = pathname === item.href || pathname?.startsWith(item.href + '/')
            const hasChildren = item.children && item.children.length > 0
            const itemSubmenuOpen = isSubmenuOpen(item.name)

            return (
              <div key={item.name}>
                <div className="flex items-center">
                  <Link
                    href={item.href}
                    className={cn(
                      'group flex-1 flex items-center px-3 py-2 text-sm font-medium rounded-lg transition-colors',
                      isActive
                        ? 'bg-primary text-primary-foreground'
                        : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                    )}
                  >
                    <span className={cn('mr-3', isActive ? 'text-primary-foreground' : 'text-muted-foreground')}>
                      {item.icon}
                    </span>
                    {navLabel(item.name)}
                  </Link>
                  {hasChildren && (
                    <button
                      onClick={(e) => toggleSubmenu(e, item.name)}
                      className={cn(
                        'p-1 rounded hover:bg-accent transition-colors',
                        itemSubmenuOpen ? 'text-foreground' : 'text-muted-foreground'
                      )}
                      aria-label={
                        itemSubmenuOpen
                          ? t('navigation.collapseSubmenu', { defaultValue: 'Collapse submenu' })
                          : t('navigation.expandSubmenu', { defaultValue: 'Expand submenu' })
                      }
                    >
                      <svg
                        className={cn(
                          'h-4 w-4 transition-transform',
                          itemSubmenuOpen ? 'rotate-90' : ''
                        )}
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                        strokeWidth={2}
                      >
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                      </svg>
                    </button>
                  )}
                </div>
                {hasChildren && itemSubmenuOpen && (
                  <div className="ml-4 mt-1 space-y-1 border-l-2 border-border pl-2">
                    {item.children!.map((child) => {
                      const isChildActive = pathname === child.href || pathname?.startsWith(child.href + '/')
                      const hasGrandchildren = child.children && child.children.length > 0
                      const grandchildKey = `${item.name}-${child.name}`
                      const isGrandchildOpen = openSubmenus.has(grandchildKey)

                      if (hasGrandchildren) {
                        return (
                          <div key={child.name}>
                            <div className="flex items-center">
                              <Link
                                href={child.href}
                                className={cn(
                                  'flex-1 flex items-center px-3 py-2 text-sm rounded-md transition-colors',
                                  isChildActive
                                    ? 'bg-primary/20 text-primary-foreground'
                                    : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                                )}
                              >
                                <span className="mr-2">{child.icon}</span>
                                {navLabel(child.name)}
                              </Link>
                              <button
                                onClick={(e) => {
                                  e.preventDefault()
                                  e.stopPropagation()
                                  toggleSubmenu(e, `${item.name}-${child.name}`)
                                }}
                                className={cn(
                                  'p-1 rounded hover:bg-accent transition-colors',
                                  isGrandchildOpen ? 'text-foreground' : 'text-muted-foreground'
                                )}
                                aria-label={
                                  isGrandchildOpen
                                    ? t('navigation.collapseSubmenu', { defaultValue: 'Collapse submenu' })
                                    : t('navigation.expandSubmenu', { defaultValue: 'Expand submenu' })
                                }
                              >
                                <svg
                                  className={cn(
                                    'h-3 w-3 transition-transform',
                                    isGrandchildOpen ? 'rotate-90' : ''
                                  )}
                                  fill="none"
                                  viewBox="0 0 24 24"
                                  stroke="currentColor"
                                  strokeWidth={2}
                                >
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                                </svg>
                              </button>
                            </div>
                            {isGrandchildOpen && (
                              <div className="ml-4 mt-1 space-y-1 border-l-2 border-border/50 pl-2">
                                {child.children!.map((grandchild) => {
                                  const hasGreatGrandchildren = grandchild.children && grandchild.children.length > 0
                                  const greatGrandchildKey = `${item.name}-${child.name}-${grandchild.name}`
                                  const isGreatGrandchildOpen = openSubmenus.has(greatGrandchildKey)
                                  const isGrandchildLinkActive = pathname === grandchild.href || pathname?.startsWith(grandchild.href + '/')

                                  if (hasGreatGrandchildren) {
                                    return (
                                      <div key={grandchild.name}>
                                        <div className="flex items-center">
                                          <Link
                                            href={grandchild.href}
                                            className={cn(
                                              'flex-1 flex items-center px-3 py-2 text-xs rounded-md transition-colors',
                                              isGrandchildLinkActive
                                                ? 'bg-primary/20 text-primary-foreground'
                                                : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                                            )}
                                          >
                                            <span className="mr-2">{grandchild.icon}</span>
                                            {navLabel(grandchild.name)}
                                          </Link>
                                          <button
                                            type="button"
                                            onClick={(e) => {
                                              e.preventDefault()
                                              e.stopPropagation()
                                              toggleSubmenu(e, greatGrandchildKey)
                                            }}
                                            className={cn(
                                              'p-1 rounded hover:bg-accent transition-colors',
                                              isGreatGrandchildOpen ? 'text-foreground' : 'text-muted-foreground'
                                            )}
                                            aria-label={isGreatGrandchildOpen ? 'Collapse' : 'Expand'}
                                          >
                                            <svg
                                              className={cn('h-3 w-3 transition-transform', isGreatGrandchildOpen ? 'rotate-90' : '')}
                                              fill="none"
                                              viewBox="0 0 24 24"
                                              stroke="currentColor"
                                              strokeWidth={2}
                                            >
                                              <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                                            </svg>
                                          </button>
                                        </div>
                                        {isGreatGrandchildOpen && (
                                          <div className="ml-4 mt-1 space-y-1 border-l-2 border-border/30 pl-2">
                                            {grandchild.children!.map((gg) => (
                                              <Link
                                                key={gg.name}
                                                href={gg.href}
                                                className={cn(
                                                  'w-full flex items-center px-3 py-2 text-xs rounded-md transition-colors',
                                                  pathname === gg.href
                                                    ? 'bg-primary/20 text-primary-foreground'
                                                    : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                                                )}
                                              >
                                                <span className="mr-2">{gg.icon}</span>
                                                {navLabel(gg.name)}
                                              </Link>
                                            ))}
                                          </div>
                                        )}
                                      </div>
                                    )
                                  }
                                  return (
                                    <Link
                                      key={grandchild.name}
                                      href={grandchild.href}
                                      className={cn(
                                        'w-full flex items-center px-3 py-2 text-xs rounded-md transition-colors',
                                        pathname === grandchild.href
                                          ? 'bg-primary/20 text-primary-foreground'
                                          : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                                      )}
                                    >
                                      <span className="mr-2">{grandchild.icon}</span>
                                      {navLabel(grandchild.name)}
                                    </Link>
                                  )
                                })}
                              </div>
                            )}
                          </div>
                        )
                      }

                      return (
                        <Link
                          key={child.name}
                          href={child.href}
                          className={cn(
                            'w-full flex items-center px-3 py-2 text-sm rounded-md transition-colors',
                            isChildActive
                              ? 'bg-primary/20 text-primary-foreground'
                              : 'text-muted-foreground hover:bg-accent hover:text-accent-foreground'
                          )}
                        >
                          <span className="mr-2">{child.icon}</span>
                          {navLabel(child.name)}
                        </Link>
                      )
                    })}
                  </div>
                )}
              </div>
            )
          })}
        </nav>
      </div>
    </aside>
  )
}

