import { Route } from '@angular/router';
import { authGuard, adminGuard } from './core/guards/auth.guard';

export const appRoutes: Route[] = [
  { path: '', redirectTo: '/dashboard', pathMatch: 'full' },
  {
    path: 'login',
    loadComponent: () => import('./features/auth/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'register',
    loadComponent: () => import('./features/auth/register.component').then((m) => m.RegisterComponent),
  },
  {
    path: 'dashboard',
    loadComponent: () => import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
    canActivate: [authGuard],
  },
  {
    path: 'chat',
    loadComponent: () => import('./features/chat/chat-page.component').then((m) => m.ChatPageComponent),
    canActivate: [authGuard],
  },
  {
    path: 'audit',
    loadComponent: () => import('./features/audit/audit.component').then((m) => m.AuditComponent),
    canActivate: [authGuard, adminGuard],
  },
  { path: '**', redirectTo: '/dashboard' },
];
