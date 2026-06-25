// Halaman Pegawai — kelola akun pegawai. Khusus pemilik.
// Dikelompokkan: Pemilik + Staf (kasir + pelayan). Tambah/ubah/hapus lewat form.

import { Plus, Pencil, UserX, User as UserIcon, Shield, Users as UsersIcon } from 'lucide-react'
import { useUsersData } from '@/features/users/useUsersData'
import { ROLE_LABELS } from '@/types'
import type { User as UserType, UserRole } from '@/types'
import { cn } from '@/lib/utils'
import {
  Button,
  IconButton,
  Badge,
  Skeleton,
  Dialog,
  Input,
  Checkbox,
  Combobox,
  EmptyState,
  Page,
  type ComboboxOption,
} from '@/design-system/primitives'

const ROLE_OPTIONS: ComboboxOption[] = [
  { value: 'cashier', label: 'Kasir' },
  { value: 'waiter', label: 'Pelayan' },
  { value: 'owner', label: 'Owner' },
]

export default function UsersPage() {
  // Semua data + form + aksi ada di controller useUsersData. View ini hanya tampilan.
  const users = useUsersData()

  return (
    <Page
      title="Manajemen User"
      subtitle="Kelola akun owner, kasir, dan waiter"
      actions={
        <Button
          variant="primary"
          size="md"
          leftIcon={<Plus className="w-4 h-4" />}
          onClick={users.openCreateModal}
        >
          Tambah User
        </Button>
      }
    >
      <div className="max-w-3xl mx-auto space-y-5">
        {users.isLoading ? (
          <div className="space-y-3">
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
            <Skeleton className="h-20" />
          </div>
        ) : (
          <>
            <UserGroup
              icon={<Shield className="w-5 h-5 text-warning-700" />}
              title="Owner"
              count={users.owners.length}
              users={users.owners}
              currentUserId={users.currentUserId}
              onEdit={users.openEditModal}
              onDelete={users.handleDelete}
            />
            <UserGroup
              icon={<UsersIcon className="w-5 h-5 text-primary-700" />}
              title="Staf - Kasir & Pelayan"
              count={users.staff.length}
              users={users.staff}
              currentUserId={users.currentUserId}
              onEdit={users.openEditModal}
              onDelete={users.handleDelete}
              emptyMessage="Belum ada staf. Tambah lewat tombol di atas."
            />
          </>
        )}

        {users.isModalOpen && (
          <Dialog
            open
            onOpenChange={(isOpen) => !isOpen && users.closeModal()}
            title={users.editingUser ? 'Edit User' : 'Tambah User Baru'}
            description={
              users.isSelfEdit ? 'Anda sedang edit akun sendiri. Role dikunci.' : undefined
            }
            size="sm"
            footer={
              <Button
                type="submit"
                form="user-form"
                variant="primary"
                size="md"
                fullWidth
                loading={users.isSaving}
              >
                Simpan
              </Button>
            }
          >
            <form id="user-form" onSubmit={users.handleSubmit} className="space-y-3">
              <Input
                label="Nama"
                type="text"
                value={users.formData.name}
                onChange={(event) =>
                  users.setFormData({ ...users.formData, name: event.target.value })
                }
                required
                autoFocus
              />
              <Input
                label={`PIN (4-6 digit)${users.editingUser ? ' - kosongkan jika tidak diubah' : ''}`}
                type="password"
                inputMode="numeric"
                value={users.formData.pin}
                onChange={(event) =>
                  users.setFormData({
                    ...users.formData,
                    pin: event.target.value.replace(/\D/g, '').slice(0, 6),
                  })
                }
                required={!users.editingUser}
                maxLength={6}
                placeholder="••••••"
              />
              <Combobox
                label="Role"
                value={users.formData.role}
                onValueChange={(value) =>
                  users.setFormData({ ...users.formData, role: value as UserRole })
                }
                options={ROLE_OPTIONS}
                disabled={users.isSelfEdit}
                helper={users.isSelfEdit ? 'Tidak dapat mengubah role sendiri' : undefined}
                searchPlaceholder="Cari role..."
              />
              {users.editingUser && !users.isSelfEdit && (
                <Checkbox
                  label="Akun aktif (bisa login & dipakai)"
                  checked={users.formData.isActive}
                  onCheckedChange={(checked) =>
                    users.setFormData({ ...users.formData, isActive: checked })
                  }
                />
              )}
            </form>
          </Dialog>
        )}
      </div>
    </Page>
  )
}

function UserGroup({
  icon,
  title,
  count,
  users,
  currentUserId,
  onEdit,
  onDelete,
  emptyMessage,
}: {
  icon: React.ReactNode
  title: string
  count: number
  users: UserType[]
  currentUserId?: number
  onEdit: (user: UserType) => void
  onDelete: (user: UserType) => void
  emptyMessage?: string
}) {
  return (
    <section>
      <h2 className="text-title font-semibold text-neutral-900 mb-3 flex items-center gap-2">
        {icon}
        {title}
        <Badge tone="neutral" size="sm">{count}</Badge>
      </h2>
      <div className="space-y-2">
        {users.length === 0 ? (
          <EmptyState title={emptyMessage ?? 'Belum ada user'} compact />
        ) : (
          users.map((user) => (
            <UserCard
              key={user.id}
              user={user}
              isCurrent={user.id === currentUserId}
              onEdit={() => onEdit(user)}
              onDelete={() => onDelete(user)}
            />
          ))
        )}
      </div>
    </section>
  )
}

function UserCard({
  user,
  isCurrent,
  onEdit,
  onDelete,
}: {
  user: UserType
  isCurrent: boolean
  onEdit: () => void
  onDelete: () => void
}) {
  return (
    <div
      className={cn(
        'bg-white rounded-xl p-3 sm:p-4 flex items-center justify-between gap-3 border border-neutral-200/60',
        !user.isActive && 'opacity-60',
      )}
    >
      <div className="flex items-center gap-3 min-w-0">
        <div
          className={cn(
            'w-10 h-10 rounded-full flex items-center justify-center shrink-0',
            user.role === 'owner' ? 'bg-warning-100' : 'bg-primary-100'
          )}
        >
          <UserIcon
            className={cn(
              'w-5 h-5',
              user.role === 'owner' ? 'text-warning-700' : 'text-primary-700'
            )}
          />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="text-body font-semibold text-neutral-900 truncate">{user.name}</p>
            {isCurrent && (
              <Badge tone="primary" size="sm">
                Anda
              </Badge>
            )}
            {!user.isActive && (
              <Badge tone="neutral" size="sm">
                Nonaktif
              </Badge>
            )}
          </div>
          <p className="text-body-sm text-neutral-600">{ROLE_LABELS[user.role]}</p>
        </div>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        <IconButton label="Edit user" icon={<Pencil />} variant="ghost" size="sm" onClick={onEdit} />
        <IconButton
          label="Nonaktifkan user"
          icon={<UserX />}
          variant="ghost"
          size="sm"
          onClick={onDelete}
          disabled={isCurrent || !user.isActive}
          className="text-danger-700 hover:bg-danger-50"
        />
      </div>
    </div>
  )
}
