/* ============================================================
   FINANCE TRACKER — ЛОГИКА ПРИЛОЖЕНИЯ
   Архитектура: модульные объекты-серв��сы + UI-контроллер
   ============================================================ */

'use strict';

/* ============================================================
   1. СЕРВИС ХРАНИЛИЩА (StorageService)
   Вся работа с localStorage сосредоточена здесь.
   Чтобы сменить хранилище (например, на IndexedDB) —
   достаточно изменить только этот объект.
   ============================================================ */
const StorageService = {
  // Ключи для localStorage
  KEYS: {
    TRANSACTIONS: 'ft_transactions',
    CATEGORIES:   'ft_categories',
  },

  // Категории по умолчанию (загружаются при первом запуске)
  DEFAULT_CATEGORIES: [
    'Продукты',
    'Транспорт',
    'Кафе и рестораны',
    'Развлечения',
    'Здоровье',
    'Одежда',
    'Коммунальные услуги',
    'Зарплата',
    'Фриланс',
    'Прочее',
  ],

  /**
   * Получить все транзакции из localStorage.
   * @returns {Array} Массив объектов транзакций
   */
  getTransactions() {
    try {
      const raw = localStorage.getItem(this.KEYS.TRANSACTIONS);
      return raw ? JSON.parse(raw) : [];
    } catch (e) {
      console.error('Ошибка чтения транзакций:', e);
      return [];
    }
  },

  /**
   * Сохранить массив транзакций в localStorage.
   * @param {Array} transactions
   */
  saveTransactions(transactions) {
    localStorage.setItem(this.KEYS.TRANSACTIONS, JSON.stringify(transactions));
  },

  /**
   * Добавить одну транзакцию.
   * @param {Object} transaction
   * @returns {Object} Сохранённая транзакция с id и датой
   */
  addTransaction(transaction) {
    const transactions = this.getTransactions();
    // Генерируем уникальный id на основе времени
    const newTransaction = {
      id:          Date.now().toString(),
      amount:      transaction.amount,
      type:        transaction.type,       // 'income' | 'expense'
      category:    transaction.category,
      description: transaction.description || '',
      date:        new Date().toISOString(),
    };
    // Добавляем в начало массива (новые — сверху)
    transactions.unshift(newTransaction);
    this.saveTransactions(transactions);
    return newTransaction;
  },

  /**
   * Удалить транзакцию по id.
   * @param {string} id
   */
  deleteTransaction(id) {
    const transactions = this.getTransactions().filter(t => t.id !== id);
    this.saveTransactions(transactions);
  },

  /**
   * Удалить все транзакции.
   */
  clearTransactions() {
    this.saveTransactions([]);
  },

  /**
   * Получить список категорий.
   * При первом запуске возвр��щает DEFAULT_CATEGORIES.
   * @returns {Array<string>}
   */
  getCategories() {
    try {
      const raw = localStorage.getItem(this.KEYS.CATEGORIES);
      if (raw) return JSON.parse(raw);
      // Первый запуск — сохраняем дефолтные категории
      this.saveCategories(this.DEFAULT_CATEGORIES);
      return [...this.DEFAULT_CATEGORIES];
    } catch (e) {
      console.error('Ошибка чтения категорий:', e);
      return [...this.DEFAULT_CATEGORIES];
    }
  },

  /**
   * Сохранить массив категорий.
   * @param {Array<string>} categories
   */
  saveCategories(categories) {
    localStorage.setItem(this.KEYS.CATEGORIES, JSON.stringify(categories));
  },

  /**
   * Добавить новую категорию.
   * @param {string} name
   * @returns {boolean} true — успешно, false — уже существует
   */
  addCategory(name) {
    const categories = this.getCategories();
    const normalized = name.trim();
    // Проверяем на дубликат (без учёта регистра)
    if (categories.some(c => c.toLowerCase() === normalized.toLowerCase())) {
      return false;
    }
    categories.push(normalized);
    this.saveCategories(categories);
    return true;
  },

  /**
   * Удалить категорию по имени.
   * @param {string} name
   */
  deleteCategory(name) {
    const categories = this.getCategories().filter(c => c !== name);
    this.saveCategories(categories);
  },
};


/* ============================================================
   2. КАЛЬКУЛЯТОР (Calculator)
   Безопасно вычисляет математические выражения из стр��ки.
   Поддерживает: +, -, *, /, скобки, десятичные числа.
   ============================================================ */
const Calculator = {
  /**
   * Проверяет, содержит ли строка математическое выражение
   * (т.е. есть ли операторы помимо числа).
   * @param {string} input
   * @returns {boolean}
   */
  isExpression(input) {
    // Ищем операторы +, -, *, / (минус не в начале строки)
    return /[+\-*/]/.test(input.replace(/^-/, ''));
  },

  /**
   * Безопасно вычисляет математическое выражение.
   * Использует Function() вместо eval() для изоляции контекста.
   * Разрешены только цифры, операторы и скобки.
   *
   * @param {string} input — строка вида "1000+250" или "5000-300*2"
   * @returns {number|null} — результат или null при ошибке
   */
  evaluate(input) {
    if (!input || !input.trim()) return null;

    // Нормализуем: заменяем запятые на точки (для р��сской раскладки)
    const normalized = input.trim().replace(/,/g, '.');

    // Белый список: только цифры, точки, операторы и скобки
    if (!/^[\d\s+\-*/.()]+$/.test(normalized)) {
      return null;
    }

    try {
      // eslint-disable-next-line no-new-func
      const result = new Function(`'use strict'; return (${normalized})`)();
      // Проверяем, что результат — конечное число
      if (typeof result !== 'number' || !isFinite(result)) return null;
      // Округляем до 2 знаков после запятой
      return Math.round(result * 100) / 100;
    } catch (e) {
      return null;
    }
  },

  /**
   * Форматирует число для отображения в превью.
   * @param {number} value
   * @returns {string}
   */
  formatPreview(value) {
    return `= ${value.toLocaleString('ru-RU')}`;
  },
};


/* ============================================================
   3. СЕРВИС ЭКСПОРТА (ExportService)
   Собирает транзакции и скачивает CSV-файл.
   ============================================================ */
const ExportService = {
  /**
   * Экранирует значение для CSV:
   * оборачивает в кавычки, если содержит запятую, кавычку или перенос.
   * @param {string|number} value
   * @returns {string}
   */
  escapeCSV(value) {
    const str = String(value ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  },

  /**
   * Форматирует дату ISO в читаемый вид для Excel.
   * @param {string} isoDate
   * @returns {string} "дд.мм.гггг чч:мм"
   */
  formatDate(isoDate) {
    const d = new Date(isoDate);
    const pad = n => String(n).padStart(2, '0');
    return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  },

  /**
   * Генерирует и скачивает CSV-файл со всеми транзакциями.
   * BOM (\uFEFF) в начале файла обеспечивает корректное отображение
   * кириллицы при открытии в Microsoft Excel.
   */
  downloadCSV() {
    const transactions = StorageService.getTransactions();

    if (transactions.length === 0) {
      return false; // Нечего экспортировать
    }

    // Заголовки столбцов
    const headers = ['Дата', 'Тип', 'Категория', 'Сумма', 'Описание'];

    // Строки данных
    const rows = transactions.map(t => [
      this.formatDate(t.date),
      t.type === 'income' ? 'Доход' : 'Расход',
      t.category,
      t.amount,
      t.description,
    ].map(this.escapeCSV).join(','));

    // Собираем CSV: BOM + заголовки + данные
    const csvContent = '\uFEFF' + [headers.join(','), ...rows].join('\r\n');

    // Создаём Blob и ссылку для скачивания
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url  = URL.createObjectURL(blob);

    // Генерируем имя файла с текущей датой
    const now      = new Date();
    const dateStr  = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const filename = `finance-tracker-${dateStr}.csv`;

    // Программно кликаем по ссылке для скачивания
    const link = document.createElement('a');
    link.href     = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    // Освобождаем память
    setTimeout(() => URL.revokeObjectURL(url), 1000);

    return true;
  },
};


/* ============================================================
   4. UI-КОНТРОЛЛЕР (App)
   Управляет DOM: рендеринг, навигация, обработчики событий.
   ============================================================ */
const App = {
  // Текущий выбранный тип транзакции
  currentType: 'expense',

  /**
   * Инициализация приложения.
   * Вызывается один раз при загрузке страницы.
   */
  init() {
    // Кэшируем ссылки на DOM-элементы
    this.cacheElements();
    // Навешиваем обработчики событий
    this.bindEvents();
    // Первоначальный рендеринг данных
    this.renderAll();
    // Регистрируем Service Worker
    this.registerServiceWorker();
  },

  /**
   * Кэшируем все нужные DOM-элементы.
   * Это быстрее, чем каждый раз вызывать getElementById.
   */
  cacheElements() {
    // Экраны
    this.screenMain = document.getElementById('screen-main');
    this.screenMenu = document.getElementById('screen-menu');

    // Шапка главного экрана
    this.totalBalance = document.getElementById('total-balance');

    // Форма добавления транзакции
    this.inputAmount      = document.getElementById('input-amount');
    this.calcPreview      = document.getElementById('calc-preview');
    this.inputCategory    = document.getElementById('input-category');
    this.inputDescription = document.getElementById('input-description');
    this.btnAdd           = document.getElementById('btn-add');

    // Список транзакций
    this.transactionsList = document.getElementById('transactions-list');
    this.btnClearAll      = document.getElementById('btn-clear-all');

    // Навигация
    this.btnOpenMenu  = document.getElementById('btn-open-menu');
    this.btnCloseMenu = document.getElementById('btn-close-menu');

    // Меню: категории
    this.inputNewCategory = document.getElementById('input-new-category');
    this.btnAddCategory   = document.getElementById('btn-add-category');
    this.categoryList     = document.getElementById('category-list');

    // Меню: экспорт
    this.btnExportCSV = document.getElementById('btn-export-csv');

    // Toast
    this.toast = document.getElementById('toast');
  },

  /**
   * Навешиваем все обработчики событий.
   */
  bindEvents() {
    // --- Навигация ---
    this.btnOpenMenu.addEventListener('click', () => this.showScreen('menu'));
    this.btnCloseMenu.addEventListener('click', () => this.showScreen('main'));

    // --- Переключатель Расход/Доход ---
    document.querySelectorAll('.type-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.type-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.currentType = btn.dataset.type;
      });
    });

    // --- Поле суммы: превью вычисления ---
    this.inputAmount.addEventListener('input', () => this.updateCalcPreview());

    // --- Поле суммы: Enter → вычислить и сохранить ---
    this.inputAmount.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.handleAddTransaction();
      }
    });

    // --- Кнопка "Добавить запись" ---
    this.btnAdd.addEventListener('click', () => this.handleAddTransaction());

    // --- Кнопка "Очистить всё" ---
    this.btnClearAll.addEventListener('click', () => this.handleClearAll());

    // --- Меню: добавить категорию ---
    this.btnAddCategory.addEventListener('click', () => this.handleAddCategory());
    this.inputNewCategory.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.handleAddCategory();
      }
    });

    // --- Меню: экспорт CSV ---
    this.btnExportCSV.addEventListener('click', () => this.handleExportCSV());
  },

  /* ---- Навигация между экранами ---- */

  /**
   * Переключает активный экран.
   * @param {'main'|'menu'} screenName
   */
  showScreen(screenName) {
    // Убираем класс active у всех экранов
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));

    if (screenName === 'menu') {
      this.screenMenu.classList.add('active');
      // Обновляем список категорий при открытии меню
      this.renderCategoryList();
    } else {
      this.screenMain.classList.add('active');
    }
  },

  /* ---- Рендеринг ---- */

  /**
   * Полный рендеринг всех данных.
   * Вызывается при инициализации.
   */
  renderAll() {
    this.renderCategorySelect();
    this.renderTransactionsList();
    this.updateBalance();
  },

  /**
   * Обновляет <select> категорий в форме.
   */
  renderCategorySelect() {
    const categories = StorageService.getCategories();
    const currentValue = this.inputCategory.value;

    // Очищаем и перестраиваем список
    this.inputCategory.innerHTML = '<option value="">— Выберите категорию —</option>';

    categories.forEach(cat => {
      const option = document.createElement('option');
      option.value       = cat;
      option.textContent = cat;
      this.inputCategory.appendChild(option);
    });

    // Восстанавливаем выбранное значение, если оно ещё существует
    if (currentValue && categories.includes(currentValue)) {
      this.inputCategory.value = currentValue;
    }
  },

  /**
   * Рендерит список категорий в меню.
   */
  renderCategoryList() {
    const categories = StorageService.getCategories();
    this.categoryList.innerHTML = '';

    if (categories.length === 0) {
      this.categoryList.innerHTML = '<li class="empty-state">Категорий нет</li>';
      return;
    }

    categories.forEach(cat => {
      const li = document.createElement('li');
      li.className = 'category-item';
      li.innerHTML = `
        <span class="category-name">${this.escapeHTML(cat)}</span>
        <button class="btn-delete-category" data-category="${this.escapeHTML(cat)}" aria-label="Удалить категорию ${this.escapeHTML(cat)}">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <polyline points="3 6 5 6 21 6"/>
            <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
            <path d="M10 11v6M14 11v6"/>
            <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/>
          </svg>
        </button>
      `;

      // Обработчик удаления категории
      li.querySelector('.btn-delete-category').addEventListener('click', (e) => {
        const categoryName = e.currentTarget.dataset.category;
        this.handleDeleteCategory(categoryName);
      });

      this.categoryList.appendChild(li);
    });
  },

  /**
   * Рендерит список транзакций.
   */
  renderTransactionsList() {
    const transactions = StorageService.getTransactions();
    this.transactionsList.innerHTML = '';

    if (transactions.length === 0) {
      this.transactionsList.innerHTML = '<li class="empty-state">Записей пока нет</li>';
      return;
    }

    transactions.forEach(t => {
      const li = this.createTransactionElement(t);
      this.transactionsList.appendChild(li);
    });
  },

  /**
   * Создаёт DOM-элемент для одной транзакции.
   * @param {Object} transaction
   * @returns {HTMLElement}
   */
  createTransactionElement(transaction) {
    const li = document.createElement('li');
    li.className = `transaction-item ${transaction.type}`;
    li.dataset.id = transaction.id;

    // Форматируем сумму
    const sign   = transaction.type === 'income' ? '+' : '−';
    const amount = Number(transaction.amount).toLocaleString('ru-RU', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });

    // Форматируем дату
    const date = new Date(transaction.date);
    const dateStr = date.toLocaleDateString('ru-RU', {
      day:   '2-digit',
      month: '2-digit',
      year:  '2-digit',
    });

    li.innerHTML = `
      <div class="transaction-info">
        <div class="transaction-category">${this.escapeHTML(transaction.category || 'Без категории')}</div>
        ${transaction.description
          ? `<div class="transaction-description">${this.escapeHTML(transaction.description)}</div>`
          : ''}
      </div>
      <div class="transaction-right">
        <span class="transaction-amount">${sign}${amount} ₽</span>
        <span class="transaction-date">${dateStr}</span>
      </div>
      <button class="btn-delete-transaction" data-id="${transaction.id}" aria-label="Удалить запись">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
          <line x1="18" y1="6" x2="6" y2="18"/>
          <line x1="6" y1="6" x2="18" y2="18"/>
        </svg>
      </button>
    `;

    // Обработчик удаления транзакции
    li.querySelector('.btn-delete-transaction').addEventListener('click', (e) => {
      const id = e.currentTarget.dataset.id;
      this.handleDeleteTransaction(id, li);
    });

    return li;
  },

  /**
   * Обновляет отображение баланса в шапке.
   */
  updateBalance() {
    const transactions = StorageService.getTransactions();

    const balance = transactions.reduce((sum, t) => {
      return t.type === 'income'
        ? sum + Number(t.amount)
        : sum - Number(t.amount);
    }, 0);

    const formatted = balance.toLocaleString('ru-RU', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });

    this.totalBalance.textContent = `${formatted} ₽`;

    // Цвет баланса: зелёный если положительный, красный если отрицательный
    this.totalBalance.style.color = balance >= 0
      ? 'var(--color-income)'
      : 'var(--color-expense)';
  },

  /* ---- Обработчики действий ---- */

  /**
   * Обновляет превью вычисления под полем суммы.
   */
  updateCalcPreview() {
    const input = this.inputAmount.value;

    if (Calculator.isExpression(input)) {
      const result = Calculator.evaluate(input);
      if (result !== null) {
        this.calcPreview.textContent = Calculator.formatPreview(result);
        this.calcPreview.classList.add('visible');
        return;
      }
    }

    // Скрываем превью если нет выражения или ошибка
    this.calcPreview.textContent = '';
    this.calcPreview.classList.remove('visible');
  },

  /**
   * Обрабатывает добавление новой транзакции.
   * Вычисляет выражение, валидирует и сохраняет.
   */
  handleAddTransaction() {
    const rawAmount  = this.inputAmount.value.trim();
    const category   = this.inputCategory.value;
    const description = this.inputDescription.value.trim();

    // Валидация: поле суммы не пустое
    if (!rawAmount) {
      this.showToast('Введите сумму', 'error');
      this.inputAmount.focus();
      return;
    }

    // Вычисляем сумму (поддержка выражений)
    const amount = Calculator.evaluate(rawAmount);

    if (amount === null || amount <= 0) {
      this.showToast('Некорректная сумма', 'error');
      this.inputAmount.focus();
      return;
    }

    // Валидация: категория выбрана
    if (!category) {
      this.showToast('Выберите категорию', 'error');
      return;
    }

    // Сохраняем транзакцию
    StorageService.addTransaction({
      amount,
      type:        this.currentType,
      category,
      description,
    });

    // Обновляем UI
    this.renderTransactionsList();
    this.updateBalance();

    // Очищаем форму
    this.inputAmount.value      = '';
    this.inputDescription.value = '';
    this.calcPreview.textContent = '';
    this.calcPreview.classList.remove('visible');

    // Уведомление
    const typeLabel = this.currentType === 'income' ? 'Доход' : 'Расход';
    this.showToast(`${typeLabel} добавлен: ${amount.toLocaleString('ru-RU')} ₽`, 'success');

    // Убираем фокус с клавиатуры (важно для мобильных)
    this.inputAmount.blur();
  },

  /**
   * Удаляет транзакцию по id с анимацией.
   * @param {string} id
   * @param {HTMLElement} element
   */
  handleDeleteTransaction(id, element) {
    // Анимация исчезновения
    element.style.transition = 'opacity 0.2s ease, transform 0.2s ease';
    element.style.opacity    = '0';
    element.style.transform  = 'translateX(20px)';

    setTimeout(() => {
      StorageService.deleteTransaction(id);
      this.renderTransactionsList();
      this.updateBalance();
    }, 200);
  },

  /**
   * Очищает все транзакции после подтверждения.
   */
  handleClearAll() {
    const transactions = StorageService.getTransactions();
    if (transactions.length === 0) {
      this.showToast('История уже пуста', 'error');
      return;
    }

    // Простое подтверждение через confirm (нативный диалог)
    if (!confirm('Удалить все записи? Это действие нельзя отменить.')) return;

    StorageService.clearTransactions();
    this.renderTransactionsList();
    this.updateBalance();
    this.showToast('История очищена', 'success');
  },

  /**
   * Добавляет новую категорию из поля ввода в меню.
   */
  handleAddCategory() {
    const name = this.inputNewCategory.value.trim();

    if (!name) {
      this.showToast('Введите название категории', 'error');
      return;
    }

    const success = StorageService.addCategory(name);

    if (!success) {
      this.showToast('Такая категория уже есть', 'error');
      return;
    }

    // Обновляем оба списка: в меню и в форме
    this.renderCategoryList();
    this.renderCategorySelect();

    this.inputNewCategory.value = '';
    this.showToast(`Категория "${name}" добавлена`, 'success');
  },

  /**
   * Удаляет категорию.
   * @param {string} name
   */
  handleDeleteCategory(name) {
    if (!confirm(`Удалить категорию "${name}"?`)) return;

    StorageService.deleteCategory(name);
    this.renderCategoryList();
    this.renderCategorySelect();
    this.showToast(`Категория "${name}" удалена`, 'success');
  },

  /**
   * Запускает экспорт в CSV.
   */
  handleExportCSV() {
    const success = ExportService.downloadCSV();
    if (success) {
      this.showToast('Файл скачивается...', 'success');
    } else {
      this.showToast('Нет данных для экспорта', 'error');
    }
  },

  /* ---- Вспомогательные методы ---- */

  /**
   * Показывает toast-уведомление.
   * @param {string} message — текст сообщения
   * @param {'success'|'error'|''} type — тип (влияет на цвет рамки)
   * @param {number} duration — длительность в мс (по умолчанию 2500)
   */
  showToast(message, type = '', duration = 2500) {
    const toast = this.toast;

    // Сбрасываем предыдущий таймер
    if (this._toastTimer) clearTimeout(this._toastTimer);

    toast.textContent = message;
    toast.className   = `toast ${type} show`;

    this._toastTimer = setTimeout(() => {
      toast.classList.remove('show');
    }, duration);
  },

  /**
   * Экранирует HTML-спецсимволы для безопасного вывода в DOM.
   * Защита от XSS при отображении пользовательских данных.
   * @param {string} str
   * @returns {string}
   */
  escapeHTML(str) {
    const div = document.createElement('div');
    div.appendChild(document.createTextNode(str));
    return div.innerHTML;
  },

  /**
   * Регистрирует Service Worker для офлайн-работы.
   */
  registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .register('./sw.js')
        .then(reg => {
          console.log('Service Worker зарегистрирован:', reg.scope);
        })
        .catch(err => {
          console.warn('Ошибка регистрации Service Worker:', err);
        });
    }
  },
};


/* ============================================================
   5. ЗАПУСК ПРИЛОЖЕНИЯ
   Ждём полной загрузки DOM перед инициализацией.
   ============================================================ */
document.addEventListener('DOMContentLoaded', () => {
  App.init();
});
