function passwordChecker(password0, password1) {
    const field0 = document.getElementById("password0");
    const field1 = document.getElementById("password1");

    if (password0 === password1) {
        field0.classList.remove("error");
        field1.classList.remove("error");
        return true;
    }

    alert("Пароли не совпадают");
    field0.classList.add("error");
    field1.classList.add("error");
    return false;
}

// Сколько дней осталось до ближайшего дня рождения (0 — сегодня)
function daysUntilBirthday(birthdayDate) {
    if (!birthdayDate) return null;

    const birth = new Date(birthdayDate);
    if (Number.isNaN(birth.getTime())) return null;

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    let next = new Date(today.getFullYear(), birth.getMonth(), birth.getDate());
    if (next < today) {
        next = new Date(today.getFullYear() + 1, birth.getMonth(), birth.getDate());
    }

    return Math.round((next - today) / 86400000);
}

function pluralRu(count, forms) {
    const n10 = count % 10;
    const n100 = count % 100;
    if (n10 === 1 && n100 !== 11) return forms[0];
    if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return forms[1];
    return forms[2];
}

document.addEventListener("DOMContentLoaded", function () {
    const interestOther = document.getElementById("interestOther");
    const interestCustom = document.getElementById("interestCustom");

    // Пункт "Своё": текст подставляется в значение чекбокса
    function syncInterest() {
        if (!interestOther || !interestCustom) return;

        const value = interestCustom.value.trim();
        interestOther.value = interestOther.checked && value ? value : "other";
        interestCustom.disabled = !interestOther.checked;
        interestCustom.hidden = !interestOther.checked;
    }

    if (interestOther && interestCustom) {
        interestOther.addEventListener("change", function () {
            syncInterest();
            if (interestOther.checked) interestCustom.focus();
        });

        interestCustom.addEventListener("input", syncInterest);
        syncInterest();
    }

    // Страна "Другая": свой вариант подставляется в значение выбранной опции
    const country = document.getElementById("country");
    const countryCustom = document.getElementById("countryCustom");
    const countryOther = country ? country.querySelector('option[value="other"]') : null;

    function syncCountry() {
        if (!country || !countryCustom || !countryOther) return;

        const isOther = country.selectedIndex === countryOther.index;
        const value = countryCustom.value.trim();

        countryOther.value = isOther && value ? value : "other";
        countryCustom.disabled = !isOther;
        countryCustom.hidden = !isOther;
    }

    if (country && countryCustom && countryOther) {
        country.addEventListener("change", function () {
            syncCountry();
            if (country.selectedIndex === countryOther.index) countryCustom.focus();
        });

        countryCustom.addEventListener("input", syncCountry);
        syncCountry();
    }

    // "Сбросить" возвращает поля в исходное состояние
    const form = document.querySelector('form[name="registration"]');
    if (form) {
        form.addEventListener("reset", function () {
            setTimeout(function () {
                syncInterest();
                syncCountry();
            }, 0);
        });
    }
});
