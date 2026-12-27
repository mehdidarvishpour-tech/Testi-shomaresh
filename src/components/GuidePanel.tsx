import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Search,
  LayoutGrid,
  FileSpreadsheet,
  QrCode,
  Smartphone,
  AlertTriangle,
  BarChart3,
  ClipboardCheck,
  History,
  FolderPlus,
  ChevronDown,
  ChevronLeft,
  Printer,
  CheckCircle2,
  Zap,
  WifiOff,
  HardDrive,
  SlidersHorizontal,
  Lock,
} from 'lucide-react';
import { normalizeDigits } from '../utils/format';

export type GuideTargetTab = 'live' | 'unknown' | 'reports' | 'closing' | 'excel' | 'audit' | 'qr';

interface GuidePanelProps {
  onNavigate: (tab: GuideTargetTab) => void;
  onOpenNewSession: () => void;
  onOpenMobileMode?: () => void;
}

interface GuideStep {
  title: string;
  detail: string;
}

interface GuideSection {
  id: string;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  targetTab?: GuideTargetTab;
  targetLabel?: string;
  steps: GuideStep[];
  tips: string[];
  keywords: string[];
}

interface FaqItem {
  id: string;
  q: string;
  a: string;
}

const WORKFLOW_STEPS: Array<{
  num: string;
  title: string;
  desc: string;
  action: 'new' | GuideTargetTab;
  btn: string;
}> = [
  {
    num: '۱',
    title: 'ایجاد پرونده',
    desc: 'نام دوره و انبار را مشخص کنید.',
    action: 'new',
    btn: 'پرونده جدید',
  },
  {
    num: '۲',
    title: 'ایمپورت اکسل',
    desc: 'فایل موجودی سیستم را آپلود کنید.',
    action: 'excel',
    btn: 'رفتن به اکسل',
  },
  {
    num: '۳',
    title: 'اتصال موبایل',
    desc: 'کد QR را اسکن و شمارش را شروع کنید.',
    action: 'qr',
    btn: 'کد QR',
  },
  {
    num: '۴',
    title: 'گزارش مغایرت',
    desc: 'کسری، مازاد و ناشناس‌ها را بررسی کنید.',
    action: 'reports',
    btn: 'گزارشات',
  },
  {
    num: '۵',
    title: 'پایان و خروجی',
    desc: 'پرونده را ببندید و اکسل نهایی بگیرید.',
    action: 'closing',
    btn: 'پایان شمارش',
  },
];

const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'sessions',
    title: 'شروع کار و مدیریت پرونده‌ها',
    subtitle: 'ایجاد پرونده انبارگردانی، جابه‌جایی بین پرونده‌ها و ثبت هویت اپراتور',
    icon: <FolderPlus className="w-5 h-5" />,
    targetTab: 'live',
    targetLabel: 'رفتن به شمارش زنده',
    steps: [
      {
        title: 'ایجاد پرونده جدید',
        detail:
          'از منوی سمت راست، کنار عنوان «پرونده‌های انبارگردانی» روی دکمه «جدید» بزنید. نام پرونده (مثلاً انبارگردانی بهمن ۱۴۰۵)، نام انبار یا شعبه و در صورت نیاز توضیحات را وارد کنید.',
      },
      {
        title: 'جابه‌جایی یا حذف پرونده',
        detail:
          'با کلیک روی نام هر پرونده در منوی کناری، کل جدول، گزارش‌ها و آمار به آن پرونده تغییر می‌کند. برای حذف پرونده‌های اضافی، نشانگر ماوس را روی نام پرونده ببرید و روی «حذف» کلیک کنید (زمانی که بیش از یک پرونده دارید).',
      },
      {
        title: 'تغییر نام اپراتور',
        detail:
          'در پایین منوی سمت راست روی نام کاربری خود و گزینه «تغییر نام» کلیک کنید. این نام در تمامی اسکن‌ها، ویرایش‌ها و تاریخچه تغییرات ثبت می‌شود تا مسئول هر تغییر مشخص باشد.',
      },
    ],
    tips: [
      'پس از ساخت پرونده جدید، برنامه به‌صورت خودکار شما را به صفحه ایمپورت اکسل هدایت می‌کند.',
      'نام اپراتور را روی موبایل هر همکار نیز جداگانه تنظیم کنید تا در گزارش‌ها تفکیک شوند.',
    ],
    keywords: ['پرونده', 'جدید', 'حذف', 'اپراتور', 'نام', 'انبار', 'شعبه'],
  },
  {
    id: 'excel',
    title: 'ایمپورت اکسل و ذخیره‌سازی بدون دیتابیس',
    subtitle: 'ورود اطلاعات کالاها از اکسل، تطبیق ستون‌ها و پشتیبان‌گیری از فایل اصلی',
    icon: <FileSpreadsheet className="w-5 h-5" />,
    targetTab: 'excel',
    targetLabel: 'رفتن به ایمپورت و اکسل',
    steps: [
      {
        title: 'آپلود فایل اکسل یا CSV',
        detail:
          'فایل کالاهای سیستم خود را روی کادر آپلود بکشید یا انتخاب کنید. همچنین می‌توانید از دکمه «دانلود فایل نمونه اکسل» یک الگوی آماده دریافت کنید.',
      },
      {
        title: 'تطبیق ستون‌ها',
        detail:
          'ستون‌های فایل شما با فیلدهای بارکد، نام کالا، موجودی سیستم (الزامی) و کد کالا، واحد شمارش، دسته‌بندی و محل قفسه (اختیاری) به‌صورت خودکار حدس زده می‌شوند و قابل تغییرند.',
      },
      {
        title: 'انتخاب حالت ادغام یا جایگزینی',
        detail:
          'در حالت «جایگزینی» لیست قبلی پاک و لیست جدید ثبت می‌شود. در حالت «ادغام»، کالاهای جدید اضافه شده و اطلاعات کالاهای موجود با حفظ شمارش‌ها به‌روزرسانی می‌گردد.',
      },
      {
        title: 'پشتیبان‌گیری و بازیابی کل اطلاعات',
        detail:
          'این نرم‌افزار نیازی به دیتابیس ندارد و تمام داده‌ها در فایل اکسل inventory_data.xlsx ذخیره می‌شوند. از بخش بالایی می‌توانید با «دانلود فایل اکسل کل سیستم» بکاپ بگیرید یا با «بازیابی از اکسل پشتیبان» آن را برگردانید.',
      },
    ],
    tips: [
      'قبل از شروع انبارگردانی جدید یا تغییرات بزرگ، یک نسخه از فایل اکسل کل سیستم دانلود کنید.',
      'بارکدها با ارقام فارسی یا عربی هم به‌صورت خودکار به انگلیسی یکدست می‌شوند.',
    ],
    keywords: ['اکسل', 'ایمپورت', 'بکاپ', 'پشتیبان', 'بازیابی', 'ستون', 'دیتابیس', 'نمونه', 'ادغام', 'جایگزینی', 'csv'],
  },
  {
    id: 'qr',
    title: 'اتصال موبایل (QR) و نصب اپلیکیشن (PWA)',
    subtitle: 'اتصال سریع گوشی بدون وارد کردن آی‌پی دستی و نصب به‌صورت اپ روی گوشی',
    icon: <QrCode className="w-5 h-5" />,
    targetTab: 'qr',
    targetLabel: 'رفتن به اتصال موبایل',
    steps: [
      {
        title: 'اسکن کد QR توسط موبایل',
        detail:
          'دکمه «اتصال موبایل» را از بالای صفحه بزنید و کد QR نمایش‌داده‌شده را با دوربین موبایل اسکن کنید. لینک اتصال به‌صورت مستقیم به همین پرونده باز می‌شود و نیازی به وارد کردن IP دستی نیست.',
      },
      {
        title: 'چاپ یا ذخیره تصویر QR',
        detail:
          'می‌توانید تصویر کد QR را دانلود کنید یا با دکمه چاپ، برگه اتصال را پرینت گرفته و در ورودی انبار نصب کنید تا همه شمارنده‌ها سریع متصل شوند.',
      },
      {
        title: 'نصب به‌صورت اپ (PWA) روی اندروید',
        detail:
          'لینک را در مرورگر Chrome باز کنید، روی دکمه نصب یا منوی سه‌نقطه بالا بزنید و گزینه «نصب برنامه / Add to Home screen» را انتخاب کنید.',
      },
      {
        title: 'نصب به‌صورت اپ (PWA) روی آیفون',
        detail:
          'لینک را در مرورگر Safari باز کنید، دکمه Share (مربع با فلش رو به بالا) را لمس کنید و گزینه «Add to Home Screen» را بزنید.',
      },
    ],
    tips: [
      'در همان صفحه QR می‌توانید لیست دستگاه‌های موبایل متصل و آنلاین را به‌صورت لحظه‌ای ببینید.',
      'برای استفاده از دوربین گوشی حتماً باید از آدرس امن HTTPS (لینک اصلی همین برنامه) استفاده شود.',
    ],
    keywords: ['موبایل', 'qr', 'کیوآر', 'نصب', 'pwa', 'اندروید', 'آیفون', 'سافاری', 'کروم', 'اتصال', 'آی‌پی', 'ip'],
  },
  {
    id: 'mobile',
    title: 'اسکن سریع با موبایل و حالت آفلاین',
    subtitle: 'استفاده از دوربین با سرعت بالا، حالت توربو، چراغ قوه و ثبت بدون اینترنت',
    icon: <Smartphone className="w-5 h-5" />,
    steps: [
      {
        title: 'شروع اسکن با دوربین',
        detail:
          'پس از باز شدن حالت موبایل، روی «شروع دوربین» بزنید. نرم‌افزار ابتدا از موتور سریع بومی (BarcodeDetector) با فوکوس خودکار استفاده می‌کند و در گوشی‌های قدیمی‌تر به‌طور خودکار به موتور جایگزین سوئیچ می‌شود.',
      },
      {
        title: 'حالت توربو (شمارش پیاپی سریع)',
        detail:
          'با فعال بودن دکمه «توربو»، هر بار اسکن بدون باز شدن پنجره اضافه، به‌صورت لحظه‌ای مقدار انتخاب‌شده (+1، +6، +12 یا +24) را روی کالا ثبت می‌کند و نتیجه در بالای صفحه نمایش داده می‌شود.',
      },
      {
        title: 'حالت عادی (وارد کردن دقیق تعداد)',
        detail:
          'اگر می‌خواهید پس از هر اسکن تعداد کارتن یا عدد دقیق را وارد کنید یا حالت «جایگزینی» بزنید، دکمه توربو را خاموش کنید تا فرم تأیید باز شود.',
      },
      {
        title: 'ثبت بارکد ناشناس و ورود دستی',
        detail:
          'اگر بارکد اسکن‌شده در لیست اکسل سیستم نباشد، فرم ثبت ناشناس باز می‌شود تا تعداد و نام پیشنهادی را ذخیره کنید. در صورت آسیب دیدن برچسب بارکد، از کادر ورود دستی استفاده کنید.',
      },
      {
        title: 'ویرایش شمارش و کارکرد آفلاین',
        detail:
          'در تب‌های «شمارش‌شده‌ها» و «ناشناس‌ها» روی موبایل می‌توانید مقدار قبلی را ویرایش کنید. اگر اینترنت قطع شود، اسکن‌ها در صف آفلاین گوشی نگه داشته می‌شوند و به محض اتصال مجدد خودکار ارسال می‌گردند.',
      },
    ],
    tips: [
      'در محیط کم‌نور انبار از دکمه چراغ قوه (فلش) روی کادر دوربین استفاده کنید.',
      'در حالت توربو برای کالاهای متفاوت هیچ مکثی وجود ندارد و اسکن بعدی فوراً ثبت می‌شود.',
      'با دکمه بازگشت به نمای سیستم می‌توانید روی همان دستگاه یا تبلت به داشبورد اصلی بروید.',
    ],
    keywords: ['دوربین', 'اسکن', 'توربو', 'سرعت', 'چراغ', 'فلش', 'آفلاین', 'اینترنت', 'قطع', 'بسته', 'کارتن', 'بارکدخوان'],
  },
  {
    id: 'live',
    title: 'صفحه شمارش زنده روی سیستم',
    subtitle: 'پایش لحظه‌ای شمارش‌ها، بارکدخوان USB، ویرایش مقادیر و مشاهده تاریخچه هر کالا',
    icon: <LayoutGrid className="w-5 h-5" />,
    targetTab: 'live',
    targetLabel: 'رفتن به شمارش زنده',
    steps: [
      {
        title: 'پایش لحظه‌ای و شاخص‌های کلیدی',
        detail:
          'بالای صفحه ۴ شاخص اصلی شامل پیشرفت شمارش اقلام، مجموع شمارش‌شده در برابر موجودی سیستم، تعداد اقلام دارای مغایرت و تعداد بارکدهای شناسایی‌نشده به‌صورت زنده به‌روز می‌شوند.',
      },
      {
        title: 'ثبت سریع با بارکدخوان سیستم (USB)',
        detail:
          'در کادر «ثبت سریع با بارکدخوان سیستم یا ورود دستی» بارکد را اسکن کرده یا بنویسید، تعداد را مشخص کنید و Enter بزنید. اگر بارکد در لیست نباشد، پیام ثبت ناشناس نمایش داده می‌شود.',
      },
      {
        title: 'فیلتر، جستجو و کپی بارکد',
        detail:
          'از تب‌های «همه / شمارش‌شده / شمارش‌نشده / دارای مغایرت / مطابق» برای فیلتر کردن جدول استفاده کنید. با کلیک روی شماره بارکد، به‌راحتی کپی می‌شود.',
      },
      {
        title: 'افزایش سریع، ویرایش و صفر کردن شمارش',
        detail:
          'در ستون عملیات می‌توانید با دکمه «+1» یک عدد بیفزایید، با «ویرایش» مقدار نهایی را اصلاح کرده و دلیل تغییر را بنویسید (یا شمارش را به حالت شمارش‌نشده بازگردانید)، و با آیکون ساعت تاریخچه همان کالا را ببینید.',
      },
    ],
    tips: [
      'هر ردیفی که از موبایل اسکن شود، به‌مدت کوتاهی روی جدول سیستم هایلایت می‌شود.',
      'دکمه «خروجی اکسل» کنار کادر جستجو یک گزارش سریع از وضعیت فعلی پرونده دانلود می‌کند.',
    ],
    keywords: ['زنده', 'لایو', 'جدول', 'جستجو', 'فیلتر', 'ویرایش', 'بارکدخوان', 'usb', 'صفر', 'کپی', 'هایلایت'],
  },
  {
    id: 'unknown',
    title: 'مدیریت بارکدهای شناسایی‌نشده',
    subtitle: 'بررسی کالاهایی که در فایل سیستم نبودند و افزودن آن‌ها به لیست اصلی',
    icon: <AlertTriangle className="w-5 h-5" />,
    targetTab: 'unknown',
    targetLabel: 'رفتن به بارکدهای ناشناس',
    steps: [
      {
        title: 'مشاهده و ثبت مستقیم',
        detail:
          'هر بارکدی که در حین اسکن موبایل یا سیستم پیدا نشود با تعداد ثبت‌شده به این بخش می‌آید. همچنین می‌توانید از فرم بالای این صفحه بارکد ناشناس را مستقیم اضافه کنید.',
      },
      {
        title: 'ویرایش نام، تعداد و یادداشت',
        detail:
          'با کلیک روی دکمه ویرایش هر ردیف می‌توانید نام دقیق کالا، تعداد شمارش‌شده یا توضیحات را اصلاح کنید. تمام تغییرات در تاریخچه ثبت می‌شود.',
      },
      {
        title: 'انتقال به لیست اصلی کالاها',
        detail:
          'اگر مطمئن هستید که کالا باید در گزارش اصلی موجودی قرار گیرد، گزینه افزودن به لیست کالاها را بزنید تا با موجودی سیستم صفر و تعداد شمارش‌شده فعلی به جدول اصلی منتقل شود.',
      },
    ],
    tips: [
      'توصیه می‌شود پیش از بستن پرونده انبارگردانی، تکلیف تمام بارکدهای ناشناس را مشخص کنید.',
    ],
    keywords: ['ناشناس', 'شناسایی', 'نشده', 'جدید', 'انتقال', 'حذف', 'مغایرت'],
  },
  {
    id: 'reports',
    title: 'گزارشات کسری و مازاد و گزارش‌ساز سلیقه‌ای',
    subtitle: 'تحلیل مغایرت‌ها، ساخت گزارش با ستون‌های دلخواه و دانلود اکسل‌های آماده',
    icon: <BarChart3 className="w-5 h-5" />,
    targetTab: 'reports',
    targetLabel: 'رفتن به گزارشات',
    steps: [
      {
        title: 'تب گزارش کسری و مازاد',
        detail:
          'خلاصه عددی کسری‌ها، مازادها، اقلام مطابق و شمارش‌نشده‌ها را ببینید. با فیلترها و مرتب‌سازی بر اساس شدت مغایرت، کالاهای دارای بیشترین اختلاف را سریع پیدا کرده و خروجی اکسل یا چاپی بگیرید.',
      },
      {
        title: 'تب گزارش‌ساز سلیقه‌ای',
        detail:
          'عنوان گزارش، محدوده ردیف‌ها (همه، فقط دارای مغایرت، کسری، مازاد و...) و فیلتر دسته‌بندی را تعیین کنید. ستون‌های دلخواه (بارکد، نام، موجودی سیستم، شمارش، مغایرت، اپراتور و...) را روشن/خاموش و جابه‌جا کنید و حتی بارکدهای ناشناس را هم به آن بیفزایید.',
      },
      {
        title: 'ذخیره قالب و خروجی‌های متنوع',
        detail:
          'چیدمان مورد علاقه‌تان را به‌عنوان قالب ذخیره کنید تا در گزارش‌های بعدی با یک کلیک فراخوانی شود. از گزارش ساخته‌شده می‌توانید خروجی اکسل (.xlsx)، فایل CSV سازگار با فارسی یا نسخه چاپی بگیرید.',
      },
      {
        title: 'تب اکسل خروجی نتیجه (فایل‌های آماده)',
        detail:
          'شامل ۴ خروجی آماده: ۱) فایل اکسل کامل ۶ برگه (خلاصه، نتیجه کامل، کسری‌ها، مازادها، شمارش‌نشده‌ها و ناشناس‌ها)، ۲) فایل اصلاح موجودی برای ورود به نرم‌افزار حسابداری، ۳) فقط کسری‌ها و ۴) فقط مازادها.',
      },
    ],
    tips: [
      'قالب‌های ذخیره‌شده در گزارش‌ساز روی مرورگر شما نگهداری می‌شوند و همیشه در دسترس هستند.',
      'فایل CSV خروجی با کدگذاری UTF-8 BOM تولید می‌شود تا حروف فارسی در اکسل به‌هم‌ریخته نمایش داده نشوند.',
    ],
    keywords: ['گزارش', 'کسری', 'مازاد', 'مغایرت', 'سلیقه', 'دلخواه', 'قالب', 'ستون', 'csv', 'اکسل', 'خروجی', 'نهایی', 'اصلاح'],
  },
  {
    id: 'closing',
    title: 'عملیات پایان انبارگردانی و صورت‌جلسه',
    subtitle: 'فرایند ۴ مرحله‌ای بستن رسمی پرونده، ثبت صفر، قفل کردن و چاپ صورت‌جلسه',
    icon: <ClipboardCheck className="w-5 h-5" />,
    targetTab: 'closing',
    targetLabel: 'رفتن به پایان انبارگردانی',
    steps: [
      {
        title: 'مرحله ۱: تکمیل صفر برای اقلام شمارش‌نشده',
        detail:
          'اگر کالاهایی هنوز اسکن نشده‌اند و واقعاً موجودی آن‌ها صفر است، می‌توانید با دکمه تأیید این مرحله همگی را یکجا با مقدار صفر و ثبت توضیح در تاریخچه نهایی کنید.',
      },
      {
        title: 'مرحله ۲ و ۳: بازبینی ناشناس‌ها و مغایرت‌ها',
        detail:
          'از پیوندهای مستقیم همین صفحه وضعیت بارکدهای شناسایی‌نشده و گزارش کسری/مازاد را بازبینی کنید تا هیچ اختلاف مهمی از قلم نیفتد.',
      },
      {
        title: 'مرحله ۴: یادداشت پایانی، قفل کردن و چاپ صورت‌جلسه',
        detail:
          'یادداشت نهایی را وارد کرده و پرونده را قفل کنید تا شمارش جدیدی از موبایل یا سیستم روی آن ثبت نشود. سپس می‌توانید فایل اکسل ۶ برگه نهایی را دانلود کنید یا «چاپ صورت‌جلسه» با محل امضا را بگیرید.',
      },
    ],
    tips: [
      'در صورت نیاز به اصلاح بعدی، مدیر انبار می‌تواند از همین بخش پرونده بسته را دوباره بازگشایی کند.',
      'در حالت بسته، تنها دکمه ویرایش و مشاهده گزارش‌ها فعال بوده و اسکن جدید مسدود است.',
    ],
    keywords: ['پایان', 'بستن', 'قفل', 'بازگشایی', 'صورت', 'جلسه', 'امضا', 'چاپ', 'صفر', 'شمارش‌نشده', 'نهایی'],
  },
  {
    id: 'audit',
    title: 'تاریخچه تغییرات و پیگیری اپراتورها',
    subtitle: 'ردیابی دقیق تمامی اسکن‌ها، ویرایش‌ها، ایمپورت‌ها و عملیات ناشناس',
    icon: <History className="w-5 h-5" />,
    targetTab: 'audit',
    targetLabel: 'رفتن به تاریخچه تغییرات',
    steps: [
      {
        title: 'بررسی تغییر مقدار و منبع ثبت',
        detail:
          'در این بخش هر رویداد با زمان دقیق، نوع عملیات، نام کالا و بارکد، مقدار قبلی و جدید، میزان تغییر (+/-)، نام اپراتور و آیکون منبع (موبایل یا سیستم) نمایش داده می‌شود.',
      },
      {
        title: 'فیلتر و جستجو',
        detail:
          'می‌توانید فقط رویدادهای «از موبایل»، «از سیستم»، «ویرایش‌ها»، «بارکد ناشناس» یا «ایمپورت اکسل» را ببینید و بر اساس بارکد، کالا، نام اپراتور یا دلیل تغییر جستجو کنید.',
      },
    ],
    tips: [
      'این گزارش به‌صورت خودکار در یکی از شیت‌های فایل اکسل خروجی پرونده نیز ذخیره می‌شود.',
    ],
    keywords: ['تاریخچه', 'تغییرات', 'لاگ', 'ردیابی', 'پیگیری', 'موبایل', 'سیستم', 'ویرایش', 'اپراتور', 'زمان'],
  },
];

const FAQ_ITEMS: FaqItem[] = [
  {
    id: 'offline',
    q: 'اگر اینترنت گوشی در گوشه‌ای از انبار قطع شود چه اتفاقی می‌افتد؟',
    a: 'شمارش‌ها متوقف نمی‌شوند. اسکن‌های موبایل به‌صورت خودکار در صف آفلاین گوشی ذخیره می‌شوند و به محض بازگشت اینترنت یا شبکه، بدون ثبت تکراری به سیستم ارسال و روی اکسل ذخیره خواهند شد.',
  },
  {
    id: 'columns',
    q: 'اگر اسم ستون‌های فایل اکسل سیستم من متفاوت باشد چطور؟',
    a: 'مهم نیست. هنگام آپلود در بخش «ایمپورت و خروجی اکسل»، یک مرحله تطبیق ستون‌ها باز می‌شود که می‌توانید برای هر فیلد (بارکد، نام کالا، موجودی سیستم و...) ستون متناظر فایل خودتان را انتخاب کنید.',
  },
  {
    id: 'camera',
    q: 'چرا دوربین روی موبایل باز نمی‌شود یا اجازه دسترسی نمی‌دهد؟',
    a: 'ابتدا مطمئن شوید لینک را با آدرس امن HTTPS (اسکن همان کد QR در نرم‌افزار) باز کرده‌اید، نه با IP ساده. همچنین در تنظیمات مرورگر (Chrome یا Safari) مجوز دسترسی به دوربین (Camera) را برای این آدرس روی Allow بگذارید.',
  },
  {
    id: 'excel-diff',
    q: 'تفاوت «فایل اکسل کل سیستم» با «اکسل خروجی نتیجه» چیست؟',
    a: '«فایل اکسل کل سیستم» (در صفحه ایمپورت اکسل) نسخه پشتیبان کامل تمام پرونده‌ها و داده‌های داخلی برنامه است و برای بازیابی به کار می‌رود. «اکسل خروجی نتیجه» (در صفحه گزارشات و پایان) یک گزارش ۶ برگه خوانا و آماده ارائه به مدیریت و حسابداری برای یک پرونده مشخص است.',
  },
  {
    id: 'mistake',
    q: 'اگر هنگام اسکن عددی اشتباه وارد شد چطور آن را اصلاح کنیم؟',
    a: 'هم از روی موبایل (تب شمارش‌شده‌ها) و هم از روی سیستم (دکمه ویرایش در جدول شمارش زنده) می‌توانید تعداد دقیق را ثبت کنید و دلیل ویرایش را بنویسید. حتی می‌توانید گزینه بازگرداندن به حالت شمارش‌نشده را بزنید. کل این اصلاح در تاریخچه تغییرات ثبت می‌شود.',
  },
];

export const GuidePanel: React.FC<GuidePanelProps> = ({
  onNavigate,
  onOpenNewSession,
  onOpenMobileMode,
}) => {
  const [query, setQuery] = useState('');
  const [activeId, setActiveId] = useState<string>('all');
  const [openFaq, setOpenFaq] = useState<string | null>(FAQ_ITEMS[0].id);

  const filteredSections = useMemo(() => {
    const q = normalizeDigits(query.trim().toLowerCase());
    return GUIDE_SECTIONS.filter((sec) => {
      if (activeId !== 'all' && sec.id !== activeId) return false;
      if (!q) return true;
      const hay = [
        sec.title,
        sec.subtitle,
        ...sec.keywords,
        ...sec.steps.map((s) => `${s.title} ${s.detail}`),
        ...sec.tips,
      ]
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [query, activeId]);

  const filteredFaqs = useMemo(() => {
    const q = normalizeDigits(query.trim().toLowerCase());
    if (!q) return FAQ_ITEMS;
    return FAQ_ITEMS.filter(
      (f) => f.q.toLowerCase().includes(q) || f.a.toLowerCase().includes(q)
    );
  }, [query]);

  return (
    <div className="space-y-6">
      {/* Header & Search */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-slate-900 font-bold text-lg">
            <BookOpen className="w-5 h-5 text-teal-700 shrink-0" />
            <span>راهنمای کامل آموزش کار با شمارش‌گر</span>
          </div>
          <p className="text-sm text-slate-600 leading-relaxed">
            آموزش گام‌به‌گام استفاده از تمام بخش‌های انبارگردانی لایو، از ایجاد پرونده و ایمپورت اکسل تا اسکن سریع موبایل، گزارش‌ساز و بستن نهایی پرونده.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="جستجو در آموزش (مثلاً توربو، آیفون)..."
              className="w-full h-10 rounded-lg border border-slate-300 bg-white pr-9 pl-3 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            className="h-10 px-3.5 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>چاپ راهنما</span>
          </button>
        </div>
      </div>

      {/* 5-step quick start workflow strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-900">مسیر سریع شروع تا پایان انبارگردانی</h2>
          {onOpenMobileMode && (
            <button
              type="button"
              onClick={onOpenMobileMode}
              className="text-xs font-medium text-teal-700 hover:text-teal-900 inline-flex items-center gap-1 cursor-pointer print:hidden"
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>باز کردن نمای اسکن موبایل</span>
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {WORKFLOW_STEPS.map((st) => (
            <div
              key={st.num}
              className="rounded-lg border border-slate-200 bg-slate-50/60 p-3.5 flex flex-col justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="w-6 h-6 rounded-full bg-teal-700 text-white text-xs font-bold flex items-center justify-center shrink-0">
                    {st.num}
                  </span>
                  <span className="text-sm font-semibold text-slate-900">{st.title}</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{st.desc}</p>
              </div>
              <button
                type="button"
                onClick={() => (st.action === 'new' ? onOpenNewSession() : onNavigate(st.action))}
                className="self-start text-xs font-medium text-teal-700 hover:text-teal-900 inline-flex items-center gap-1 cursor-pointer print:hidden"
              >
                <span>{st.btn}</span>
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Feature Highlights Row */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-start gap-3">
          <HardDrive className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-semibold text-slate-900">بدون نیاز به دیتابیس</div>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              ذخیره‌سازی مستقیم و خودکار همه اطلاعات در فایل اکسل.
            </p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-start gap-3">
          <Zap className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-semibold text-slate-900">اسکن سریع توربو</div>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              ثبت پیاپی با انتخاب +1، +6، +12 یا +24 با دوربین موبایل.
            </p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-start gap-3">
          <WifiOff className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-semibold text-slate-900">مقاوم در برابر قطعی اینترنت</div>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              صف آفلاین موبایل و ارسال خودکار بدون تکرار پس از اتصال.
            </p>
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4 flex items-start gap-3">
          <SlidersHorizontal className="w-5 h-5 text-teal-700 shrink-0 mt-0.5" />
          <div>
            <div className="text-sm font-semibold text-slate-900">گزارش‌ساز سلیقه‌ای</div>
            <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
              ساخت و ذخیره قالب دلخواه با خروجی اکسل، CSV و چاپ.
            </p>
          </div>
        </div>
      </div>

      {/* Category Filter Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 print:hidden">
        <button
          type="button"
          onClick={() => setActiveId('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
            activeId === 'all'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
          }`}
        >
          همه بخش‌ها
        </button>
        {GUIDE_SECTIONS.map((sec) => (
          <button
            key={sec.id}
            type="button"
            onClick={() => setActiveId(sec.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeId === sec.id
                ? 'bg-teal-700 text-white border-teal-700'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {sec.title}
          </button>
        ))}
      </div>

      {/* Guide Sections */}
      {filteredSections.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl py-12 px-6 text-center">
          <p className="text-sm font-medium text-slate-800">
            مطلبی با عبارت «{query}» در راهنما پیدا نشد.
          </p>
          <button
            type="button"
            onClick={() => {
              setQuery('');
              setActiveId('all');
            }}
            className="mt-3 text-xs font-medium text-teal-700 hover:text-teal-900 cursor-pointer"
          >
            نمایش تمام بخش‌های آموزش
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredSections.map((sec) => (
            <section
              key={sec.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 break-inside-avoid"
            >
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center shrink-0">
                      {sec.icon}
                    </div>
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-slate-900">{sec.title}</h3>
                      <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{sec.subtitle}</p>
                    </div>
                  </div>
                </div>

                <ol className="space-y-3 border-t border-slate-100 pt-3">
                  {sec.steps.map((step, idx) => (
                    <li key={idx} className="flex items-start gap-2.5 text-sm">
                      <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-bold flex items-center justify-center shrink-0 mt-0.5 tabular-nums">
                        {idx + 1}
                      </span>
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900">{step.title}</div>
                        <p className="text-xs text-slate-600 leading-relaxed mt-0.5">
                          {step.detail}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>

                {sec.tips.length > 0 && (
                  <div className="rounded-lg bg-slate-50 border border-slate-200/80 p-3 space-y-1.5">
                    {sec.tips.map((tip, i) => (
                      <div key={i} className="flex items-start gap-2 text-xs text-slate-700">
                        <CheckCircle2 className="w-3.5 h-3.5 text-teal-700 shrink-0 mt-0.5" />
                        <span className="leading-relaxed">{tip}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {sec.targetTab && sec.targetLabel && (
                <div className="pt-2 border-t border-slate-100 flex items-center justify-end print:hidden">
                  <button
                    type="button"
                    onClick={() => onNavigate(sec.targetTab!)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-700 hover:text-teal-900 cursor-pointer"
                  >
                    <span>{sec.targetLabel}</span>
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {/* FAQ / Troubleshooting */}
      {filteredFaqs.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden break-inside-avoid">
          <div className="p-5 border-b border-slate-200 flex items-center gap-2">
            <Lock className="w-4 h-4 text-teal-700 shrink-0" />
            <h2 className="text-base font-bold text-slate-900">سؤالات پرتکرار و رفع مشکل</h2>
          </div>

          <div className="divide-y divide-slate-100">
            {filteredFaqs.map((faq) => {
              const isOpen = openFaq === faq.id;
              return (
                <div key={faq.id}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : faq.id)}
                    className="w-full px-5 py-3.5 flex items-center justify-between gap-3 text-right hover:bg-slate-50/70 transition-colors cursor-pointer"
                  >
                    <span className="text-sm font-medium text-slate-900">{faq.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-4 text-xs sm:text-sm text-slate-600 leading-relaxed">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
