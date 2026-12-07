import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createClient as createServerClient } from '@/lib/supabase-server'

// Ажилтны нууц үгийг админ/эрхлэгч шинээр тохируулна.
// Нууц үгийг лог-д бичихгүй, хариунд буцаахгүй.
// АНХААР: middleware нь /api замыг шалгадаггүй тул нэвтрэлт, эрхийг ЭНД шалгана.

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(request: Request) {
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!serviceKey) return NextResponse.json({ error: 'SUPABASE_SERVICE_ROLE_KEY тохируулаагүй байна' }, { status: 500 })

  const supabase = await createServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Нэвтрээгүй' }, { status: 401 })

  const { data: me } = await supabase
    .from('employees').select('is_admin, role').eq('auth_user_id', user.id).maybeSingle()
  if (!me?.is_admin && me?.role !== 'erhlegch') {
    return NextResponse.json({ error: 'Зөвхөн админ, эрхлэгч нууц үг солино' }, { status: 403 })
  }

  const body = await request.json().catch(() => null) as { employee_id?: string; password?: string } | null
  const employeeId = body?.employee_id
  const password = body?.password
  if (!employeeId || !UUID_RE.test(employeeId) || typeof password !== 'string') {
    return NextResponse.json({ error: 'Буруу хүсэлт' }, { status: 400 })
  }
  if (password.length < 8) {
    return NextResponse.json({ error: 'Нууц үг хамгийн багадаа 8 тэмдэгт байх ёстой' }, { status: 400 })
  }

  const { data: emp } = await supabase
    .from('employees').select('id, auth_user_id').eq('id', employeeId).maybeSingle()
  if (!emp) return NextResponse.json({ error: 'Ажилтан олдсонгүй' }, { status: 404 })
  if (!emp.auth_user_id) {
    return NextResponse.json({ error: 'Энэ ажилтанд нэвтрэх эрх үүсгээгүй байна. Эхлээд «Эрх үүсгэх» дарна уу.' }, { status: 400 })
  }

  const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { error } = await admin.auth.admin.updateUserById(emp.auth_user_id, { password })
  if (error) {
    // Нууц үг, нэр лог-д орохгүй: зөвхөн алдааны төрөл
    const code = (error as { code?: string }).code || ''
    console.error('reset-password: алдаа', error.status || '', code)
    const notFound = /not found|no user/i.test(error.message) || code === 'user_not_found'
    const weak = code === 'weak_password' || /password/i.test(error.message)
    return NextResponse.json({
      error: notFound
        ? 'Нэвтрэх эрх олдсонгүй (ажилтны бүртгэл холбоосгүй байна). Супервайзерт мэдэгдэнэ үү.'
        : weak
          ? 'Нууц үг хүлээн зөвшөөрөгдсөнгүй (хэт энгийн эсвэл хориотой). Урт, олон төрлийн тэмдэгттэй нууц үг оруулна уу.'
          : 'Нууц үг солиход алдаа гарлаа',
      detail: `${error.status || ''} ${code} ${error.message}`.trim().slice(0, 200),
    }, { status: 400 })
  }
  return NextResponse.json({ success: true })
}
