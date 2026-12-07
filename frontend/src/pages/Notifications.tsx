import { NavBar } from "../Components.js";

export function Notifications() {
    return (
        <>
            <NavBar/>
            <div className="notifs-grid">
                <div></div>
                <div className="notifs-grid-center">
                    <h1 className="page-title">
                        Notifications
                    </h1>
                </div>
                <div></div>
            </div>
        </>
    )
}

export default Notifications;
