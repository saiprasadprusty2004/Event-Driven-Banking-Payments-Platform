import { expect, test } from '@playwright/test'

test('customer can sign in and open the transfer workflow', async ({ page }) => {
  await page.goto('/login')
  await page.getByRole('button', { name: 'Sign in securely' }).click()
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible()
  await page.getByRole('button', { name: 'Make transfer' }).click()
  await expect(page.getByRole('heading', { name: 'Move money' })).toBeVisible()
  await expect(page.getByText('Protected by design')).toBeVisible()
})

test('administrator can inspect and edit typed fraud controls', async ({ page }) => {
  await page.goto('/login')
  await page.getByLabel('Email').fill('admin@bank.local')
  await page.getByLabel('Password').fill('Admin@123')
  await page.getByRole('button', { name: 'Sign in securely' }).click()
  await page.getByRole('button', { name: 'Operations' }).click()
  await expect(page.getByRole('heading', { name: 'Fraud rule catalog' })).toBeVisible()
  await expect(page.getByText('MAX AMOUNT')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Latest evaluations' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Outbox' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Exhausted consumer events' })).toBeVisible()
})
