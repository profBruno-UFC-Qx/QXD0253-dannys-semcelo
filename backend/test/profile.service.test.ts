import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  ProfileValidationError,
  updateProfile,
  type ProfileRepository,
} from '../src/services/profile.service.js'

const savedProfile = {
  phone: '(88) 99999-0000',
  notificationsActive: true,
  preferences: ['ALIMENTOS', 'VOLUNTARIADO'],
  address: {
    street: 'Rua Central',
    number: '10',
    complement: null,
    district: 'Centro',
    city: 'Quixadá',
    state: 'CE',
    zipCode: '63900000',
    reference: null,
  },
}

function createRepository(): ProfileRepository {
  return {
    findByUserId: async () => savedProfile,
    update: async () => savedProfile,
  }
}

test('updates and normalizes phone, notification categories and address', async () => {
  let received: unknown
  const repository: ProfileRepository = {
    findByUserId: async () => savedProfile,
    update: async (_userId, input) => {
      received = input
      return savedProfile
    },
  }

  const result = await updateProfile('user-1', {
    phone: '(88) 99999-0000',
    notificationsActive: false,
    preferences: ['ALIMENTOS', 'ALIMENTOS', 'SAUDE'],
    address: {
      street: ' Rua Central ',
      number: ' 10 ',
      complement: '',
      district: ' Centro ',
      city: ' Quixadá ',
      state: 'ce',
      zipCode: '63900-000',
      reference: '',
    },
  }, repository)

  assert.deepEqual(received, {
    phone: '(88) 99999-0000',
    notificationsActive: false,
    preferences: ['ALIMENTOS', 'SAUDE'],
    address: {
      street: 'Rua Central',
      number: '10',
      complement: null,
      district: 'Centro',
      city: 'Quixadá',
      state: 'CE',
      zipCode: '63900000',
      reference: null,
    },
  })
  assert.equal(result, savedProfile)
})

test('rejects incomplete address and unsupported notification categories', async () => {
  const repository = createRepository()

  await assert.rejects(
    updateProfile('user-1', {
      phone: null,
      notificationsActive: true,
      preferences: [],
      address: {
        street: '',
        number: null,
        complement: null,
        district: 'Centro',
        city: 'Quixadá',
        state: 'CE',
        zipCode: '63900000',
        reference: null,
      },
    }, repository),
    ProfileValidationError,
  )

  await assert.rejects(
    updateProfile('user-1', {
      phone: null,
      notificationsActive: true,
      preferences: ['INEXISTENTE'],
      address: null,
    }, repository),
    ProfileValidationError,
  )
})

test('rejects invalid phone numbers', async () => {
  await assert.rejects(
    updateProfile('user-1', {
      phone: 'abc',
      notificationsActive: true,
      preferences: [],
      address: null,
    }, createRepository()),
    ProfileValidationError,
  )
})
