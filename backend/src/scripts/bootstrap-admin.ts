import { prisma } from '../database/prisma.js'
import {
  AdministratorAlreadyProvisionedError,
  BootstrapEmailInUseError,
  BootstrapValidationError,
  bootstrapFirstAdministrator,
} from '../services/admin-bootstrap.service.js'

async function run(): Promise<void> {
  const { BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL, BOOTSTRAP_ADMIN_PASSWORD } = process.env
  if (!BOOTSTRAP_ADMIN_NAME || !BOOTSTRAP_ADMIN_EMAIL || !BOOTSTRAP_ADMIN_PASSWORD) {
    throw new BootstrapValidationError(
      'Defina BOOTSTRAP_ADMIN_NAME, BOOTSTRAP_ADMIN_EMAIL e BOOTSTRAP_ADMIN_PASSWORD para provisionar o primeiro administrador.',
    )
  }

  const administrator = await bootstrapFirstAdministrator({
    name: BOOTSTRAP_ADMIN_NAME,
    email: BOOTSTRAP_ADMIN_EMAIL,
    password: BOOTSTRAP_ADMIN_PASSWORD,
  })
  console.log(`Administrador inicial provisionado: ${administrator.email}`)
}

try {
  await run()
} catch (error) {
  if (
    error instanceof BootstrapValidationError
    || error instanceof AdministratorAlreadyProvisionedError
    || error instanceof BootstrapEmailInUseError
  ) {
    console.error(error.message)
  } else {
    console.error('Falha ao provisionar o administrador inicial.')
  }
  process.exitCode = 1
} finally {
  await prisma.$disconnect()
}
