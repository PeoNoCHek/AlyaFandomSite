// Страница "Поздравляем!": данные приходят через GET-параметры формы
document.addEventListener("DOMContentLoaded", function () {
    const params = new URLSearchParams(window.location.search);

    const login = (params.get("login") || "").trim();
    const birthdate = params.get("birthdate") || "";

    const text = document.getElementById("congrats-text");
    const extra = document.getElementById("congrats-birthday");

    text.textContent = login
        ? "«" + login + "», вы успешно зарегистрировались!"
        : "Вы успешно зарегистрировались!";

    const days = daysUntilBirthday(birthdate);
    if (days === null) return;

    if (days === 0) {
        extra.textContent = "Сегодня ваш день рождения — с днём рождения! 🎂";
    } else {
        extra.textContent =
            "До дня рождения осталось " + days + " " + pluralRu(days, ["день", "дня", "дней"]) + ".";
    }

    extra.hidden = false;
});
